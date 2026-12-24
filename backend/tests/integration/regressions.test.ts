import { createHmac } from 'node:crypto';

import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { inboxService } from '../../src/modules/inbox/index.js';
import { PaymentModel } from '../../src/modules/payments/payment.model.js';
import { paymentService } from '../../src/modules/payments/index.js';
import { SupportConversationModel, SupportMessageModel } from '../../src/modules/support/support.model.js';
import { ConsultationModel } from '../../src/modules/teleconsult/teleconsult.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, requestCode, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';
import { payInApp } from '../helpers/pay.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch' | 'delete';

const saved = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET, mock: env.MOCK_PAYMENTS };

/** One test per bug found in the December 2026 audit, so none of them comes back. */
describe('bugs that must not come back', () => {
  let admin: Who;
  let patient: Who;
  let other: Who;
  let branchId: string;
  let doctorId: string;
  let cbc: string;

  const call = (who: Who, method: Method, path: string, body?: object) => {
    const agent = request(app);
    const req = agent[method](`/api/v1${path}`).set({ Authorization: `Bearer ${who.token}` });
    return body ? req.send(body) : req;
  };
  const login = async (email: string): Promise<Who> => {
    const res = await signIn(app, email);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const make = async (path: string, body: object) =>
    (await call(admin, 'post', path, body).expect(201)).body.data.id as string;

  const tomorrow = addHospitalDays(hospitalToday(), 1);
  const bookVisit = (time: string, who = patient, date = tomorrow) =>
    call(who, 'post', '/appointments', { doctorId, date, time });
  const orderTests = (who = patient, date = tomorrow) =>
    call(who, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date });
  const visit = async (id: string) => (await call(admin, 'get', `/appointments/${id}`).expect(200)).body.data;
  const order = async (id: string, who = patient) =>
    (await call(who, 'get', `/diagnostics/orders/${id}`).expect(200)).body.data;
  /** Opens the online payment now, to complete it later. */
  const startPaying = async (purpose: string, referenceId: string, who = patient) =>
    (await call(who, 'post', '/payments/checkout', { purpose, referenceId }).expect(201)).body.data
      .paymentId as string;
  const finishPaying = (paymentId: string, who = patient) =>
    call(who, 'post', `/payments/mock/${paymentId}/complete`, { outcome: 'success' }).expect(200);
  const payment = async (id: string, who = patient) =>
    (await call(who, 'get', `/payments/mine/${id}`).expect(200)).body.data;
  beforeEach(async () => {
    env.RAZORPAY_KEY_ID = undefined; // the built-in test gateway
    env.RAZORPAY_KEY_SECRET = undefined;
    const passwordHash = await hashPassword('password123');
    await UserModel.create({ name: 'Root Admin', email: 'root@example.com', role: 'admin', passwordHash });
    admin = await login('root@example.com');
    const person = async (name: string, email: string) => {
      const mobile = newMobile();
      await UserModel.create({ name, email, role: 'patient', mobile, phone: mobile });
      return login(email);
    };
    patient = await person('Asha Rao', 'asha@example.com');
    other = await person('Vikram Joshi', 'vikram@example.com');

    branchId = await make('/branches', {
      name: 'Main',
      code: 'MAIN',
      address: '12 MG Road',
      city: 'Pune',
      phone: '+91 20 1234 5678',
    });
    cbc = await make('/diagnostics/tests', {
      name: 'Complete Blood Count',
      code: 'CBC',
      category: 'Pathology',
      price: 600,
      branchIds: [branchId],
      turnaroundHours: 24,
    });
    const departmentId = await make('/departments', { name: 'General Medicine' });
    doctorId = await make('/doctors', {
      name: 'Dr. Rohan Mehta',
      branchId,
      departmentId,
      qualification: 'MBBS',
      experienceYears: 5,
      consultationFee: 700,
      slotMinutes: 20,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
    });
  });

  afterEach(() => {
    env.RAZORPAY_KEY_ID = saved.id;
    env.RAZORPAY_KEY_SECRET = saved.secret;
    env.MOCK_PAYMENTS = saved.mock;
  });

  const setStatus = (path: string, status: string) =>
    call(admin, 'patch', path, { status, reason: 'Doctor is away' });
  const revenue = async () => (await call(admin, 'get', '/payments/revenue').expect(200)).body.data;

  it('gives the money back when the hospital cancels a paid visit or paid lab tests', async () => {
    const v = (await bookVisit('10:00').expect(201)).body.data.id as string;
    const visitPayment = await payInApp(app, patient.token, 'appointment', v);
    const o = (await orderTests().expect(201)).body.data.id as string;
    const orderPayment = await payInApp(app, patient.token, 'lab_order', o);
    expect(await revenue()).toMatchObject({ total: 1300, refunded: 0, net: 1300 });

    await setStatus(`/appointments/${v}/status`, 'cancelled').expect(200);
    await setStatus(`/diagnostics/orders/${o}/status`, 'cancelled').expect(200);

    expect(await payment(visitPayment)).toMatchObject({
      refundedAmount: 700,
      refunds: [{ status: 'done', amount: 700, reason: 'Doctor is away' }],
    });
    expect(await payment(orderPayment)).toMatchObject({ refunds: [{ status: 'done', amount: 600 }] });
    expect(await visit(v)).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(await order(o)).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    // What was given back is no longer counted as earned.
    expect(await revenue()).toMatchObject({ total: 1300, refunded: 1300, net: 0, count: 2 });
    const report = (await call(admin, 'get', '/reports/summary').expect(200)).body.data;
    expect(report.revenue).toMatchObject({ total: 1300, refunded: 1300, net: 0 });
    const overview = (await call(admin, 'get', '/dashboard/overview').expect(200)).body.data;
    expect(overview.kpis.revenueMonth).toBe(0);
  });

  it('puts money taken at the counter on the refund list when the visit is cancelled', async () => {
    const v = (
      await call(admin, 'post', '/appointments', {
        patientId: patient.id,
        doctorId,
        date: tomorrow,
        time: '10:00',
      }).expect(201)
    ).body.data.id as string;
    await call(admin, 'post', '/payments/counter', {
      purpose: 'appointment',
      referenceId: v,
      method: 'cash',
    }).expect(201);
    await setStatus(`/appointments/${v}/status`, 'cancelled').expect(200);
    const open = (await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data;
    expect(open).toHaveLength(1);
    expect(open[0].refunds).toMatchObject([{ status: 'manual', amount: 700 }]);
    // Still with the hospital until it is handed over.
    expect(await revenue()).toMatchObject({ total: 700, refunded: 0, net: 700 });
    await call(admin, 'post', `/payments/${open[0].id}/refunds/${open[0].refunds[0].id}/complete`, {}).expect(
      200,
    );
    expect(await revenue()).toMatchObject({ refunded: 700, net: 0 });
  });

  it('sends a second payment for the same visit back by itself, also those owed from before', async () => {
    const v = (
      await call(admin, 'post', '/appointments', {
        patientId: patient.id,
        doctorId,
        date: tomorrow,
        time: '10:00',
      }).expect(201)
    ).body.data.id as string;
    const online = await startPaying('appointment', v);
    await call(admin, 'post', '/payments/counter', {
      purpose: 'appointment',
      referenceId: v,
      method: 'cash',
    }).expect(201);
    await finishPaying(online);
    expect(await payment(online)).toMatchObject({
      status: 'refund_due',
      refundedAmount: 700,
      refunds: [{ status: 'done', amount: 700 }],
    });
    // The visit stays paid by the cash; the second payment never counted as income.
    expect(await visit(v)).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(await revenue()).toMatchObject({ total: 700, refunded: 0, net: 700 });
    await call(patient, 'get', `/payments/${online}/receipt.pdf`).expect(200);

    await PaymentModel.updateOne({ _id: online }, { $unset: { refunds: 1, refundedAmount: 1 } });
    await paymentService.reconcile();
    await paymentService.reconcile();
    expect((await payment(online)).refunds).toMatchObject([{ status: 'done', amount: 700 }]);
  });

  describe('payments the bank approved but Razorpay has not captured', () => {
    const start = async () => {
      env.RAZORPAY_KEY_ID = saved.id;
      env.RAZORPAY_KEY_SECRET = saved.secret;
      const v = (
        await call(admin, 'post', '/appointments', {
          patientId: patient.id,
          doctorId,
          date: tomorrow,
          time: '10:00',
        }).expect(201)
      ).body.data.id as string;
      const asked: string[] = [];
      let status = 'authorized';
      let captureWorks = true;
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        asked.push(`${init?.method ?? 'GET'} ${String(url).replace('https://api.razorpay.com/v1', '')}`);
        if (String(url).endsWith('/capture')) {
          if (!captureWorks) return Response.json({ error: {} }, { status: 400 });
          expect(JSON.parse(String(init!.body))).toEqual({ amount: 70_000, currency: 'INR' });
          status = 'captured';
          return Response.json({ id: 'pay_1', status });
        }
        if (String(url).endsWith('/orders')) return Response.json({ id: 'order_cap', amount: 70_000 });
        if (String(url).endsWith('/payments')) return Response.json({ items: [{ id: 'pay_1', status }] });
        return Response.json({ id: 'pay_1', status });
      });
      await startPaying('appointment', v);
      const razorpaySignature = createHmac('sha256', saved.secret!).update('order_cap|pay_1').digest('hex');
      const verify = () =>
        call(patient, 'post', '/payments/verify', {
          razorpayOrderId: 'order_cap',
          razorpayPaymentId: 'pay_1',
          razorpaySignature,
        }).expect(200);
      return { v, asked, spy, verify, failCapture: (fails: boolean) => (captureWorks = !fails) };
    };

    it('captures it, then confirms the visit', async () => {
      const t = await start();
      expect((await t.verify()).body.data.status).toBe('paid');
      expect(t.asked).toContain('POST /payments/pay_1/capture');
      expect((await visit(t.v)).paymentStatus).toBe('paid');
      t.spy.mockRestore();
    });

    it('does not count it as paid while it cannot be captured, and tries again later', async () => {
      const t = await start();
      t.failCapture(true);
      expect((await t.verify()).body.data.status).toBe('pending');
      expect((await visit(t.v)).paymentStatus).toBe('unpaid');
      t.failCapture(false);
      await paymentService.reconcile(new Date(Date.now() + 15 * 60_000));
      expect((await visit(t.v)).paymentStatus).toBe('paid');
      t.spy.mockRestore();
    });
  });

  it('refuses a report for lab tests that are not paid yet', async () => {
    const o = (await orderTests().expect(201)).body.data;
    expect(o.status).toBe('pending_payment');
    await request(app)
      .post(`/api/v1/diagnostics/orders/${o.id}/reports`)
      .set({ Authorization: `Bearer ${admin.token}` })
      .attach('file', Buffer.from('%PDF-1.4 test'), 'report.pdf')
      .expect(400);
    expect((await order(o.id)).status).toBe('pending_payment');
  });

  it('never offers a time that overlaps a visit booked before the slot length changed', async () => {
    const v = (await bookVisit('10:00').expect(201)).body.data.id as string; // 10:00 to 10:20
    await payInApp(app, patient.token, 'appointment', v);
    await call(admin, 'patch', `/doctors/${doctorId}`, { slotMinutes: 15 }).expect(200);
    const slots = (
      await call(patient, 'get', `/appointments/availability?doctorId=${doctorId}&date=${tomorrow}`).expect(
        200,
      )
    ).body.data.slots as { time: string; available: boolean }[];
    const free = (time: string) => slots.find((s) => s.time === time)!.available;
    expect([free('09:45'), free('10:00'), free('10:15'), free('10:30')]).toEqual([true, false, false, true]);
    await bookVisit('10:15', other).expect(409);
  });

  it('starts a free membership plan at once', async () => {
    const plan = await make('/memberships/plans', {
      name: 'Welcome',
      price: 0,
      validityDays: 30,
      benefits: [{ key: 'consultation_discount', type: 'percent', value: 10 }],
    });
    const bought = (await call(patient, 'post', '/memberships/purchase', { planId: plan }).expect(201)).body
      .data;
    expect(bought).toMatchObject({ status: 'active', memberNo: expect.any(String) });
  });

  it('tells staff about the visits of a doctor who is switched off', async () => {
    const v = (await bookVisit('10:00').expect(201)).body.data.id as string;
    await payInApp(app, patient.token, 'appointment', v);
    await call(admin, 'patch', `/doctors/${doctorId}`, { isActive: false }).expect(200);
    const alerts = await InboxModel.find({ event: 'staff.doctor_deactivated' }).lean();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ link: `/admin/appointments?doctorId=${doctorId}` });
    expect(alerts[0]!.title).toMatch(/1 booking$/);
    // Said once, when it happens.
    await call(admin, 'patch', `/doctors/${doctorId}`, { isActive: false }).expect(200);
    expect(await InboxModel.countDocuments({ event: 'staff.doctor_deactivated' })).toBe(1);
  });

  it('gives the grace minutes again after a check-in is undone', async () => {
    const v = (
      await call(admin, 'post', '/appointments', {
        patientId: patient.id,
        doctorId,
        date: tomorrow,
        time: '10:00',
      }).expect(201)
    ).body.data.id as string;
    const startsAt = new Date(Date.now() - 3 * 60 * 60_000);
    await AppointmentModel.updateOne({ _id: v }, { status: 'checked_in', date: hospitalToday(), startsAt });
    await appointmentService.undoCheckIn(v);
    await appointmentService.sweep();
    expect((await visit(v)).status).toBe('booked');
    await appointmentService.sweep(new Date(Date.now() + 2 * 60 * 60_000));
    expect((await AppointmentModel.findById(v).lean())!.status).toBe('missed');
  });

  it('sends notifications a restart cut short, once, and leaves old ones to staff', async () => {
    const pending = (minutesAgo: number, createdAt: Date) =>
      InboxModel.create({
        userId: patient.id,
        event: 'visit.test',
        title: 'T',
        body: 'B',
        createdAt,
        deliveries: [
          {
            channel: 'email',
            status: 'pending',
            attempts: 0,
            at: new Date(Date.now() - minutesAgo * 60_000),
          },
        ],
      });
    const cut = await pending(10, new Date());
    const fresh = await pending(1, new Date()); // still being sent
    const old = await pending(3 * 24 * 60, new Date(Date.now() - 3 * 24 * 60 * 60_000));
    expect(await inboxService.resendStuck()).toBe(1);
    expect(await inboxService.resendStuck()).toBe(0);
    const after = async (m: { _id: unknown }) => (await InboxModel.findById(m._id).lean())!.deliveries[0];
    expect(await after(cut)).toMatchObject({ status: 'skipped', attempts: 1 }); // no mail server in tests
    expect(await after(fresh)).toMatchObject({ status: 'pending' });
    expect(await after(old)).toMatchObject({ status: 'failed', error: 'Sending was interrupted' });
  });

  it('erases support chats and messages, and ends free video consultations, with the account', async () => {
    const chat = await SupportConversationModel.create({
      patientId: patient.id,
      name: 'Asha Rao',
      phone: '9876543210',
      lastMessage: 'Hi',
    });
    await SupportMessageModel.create({ conversationId: chat._id, sender: 'visitor', body: 'Hi' });
    const kept = await SupportConversationModel.create({
      patientId: other.id,
      name: 'Vikram',
      lastMessage: 'Yo',
    });
    const me = await UserModel.findById(patient.id).lean();
    await call(patient, 'post', '/account/delete', {
      code: await (async () => {
        const sent = await call(patient, 'post', '/account/delete/code').expect(200);
        return sent.body.data.devCode as string;
      })(),
    }).expect(204);
    expect(me!.mobile).toBeTruthy();
    expect(await SupportConversationModel.find().lean()).toMatchObject([{ _id: kept._id }]);
    expect(await SupportMessageModel.countDocuments()).toBe(0);
    expect(await InboxModel.countDocuments({ userId: patient.id })).toBe(0);
    expect(await ConsultationModel.countDocuments({ patientId: patient.id, status: 'scheduled' })).toBe(0);
  });

  it('shows a blog dated in the future only from that day', async () => {
    const post = (title: string, publishedAt: string) =>
      call(admin, 'post', '/blogs', {
        title,
        excerpt: 'About it, in short.',
        category: 'Health',
        authorName: 'Dr. A',
        isPublished: true,
        publishedAt,
        sections: [{ heading: 'One', body: 'Text of the article.' }],
      }).expect(201);
    const today = (await post('Out today', hospitalToday())).body.data;
    const later = (await post('Out tomorrow', tomorrow)).body.data;
    const seen = (await request(app).get('/api/v1/blogs').expect(200)).body.data as { id: string }[];
    expect(seen.map((b) => b.id)).toEqual([today.id]);
    await request(app).get(`/api/v1/blogs/${later.slug}`).expect(404);
    await call(admin, 'get', `/blogs/${later.slug}`).expect(200);
    expect((await call(admin, 'get', '/blogs').expect(200)).body.data).toHaveLength(2);
    const map = (await request(app).get('/api/v1/seo/sitemap.xml').expect(200)).text;
    expect(map).toContain(today.slug);
    expect(map).not.toContain(later.slug);
  });

  describe('signing in', () => {
    const cookieOf = (res: { headers: Record<string, unknown> }) =>
      (res.headers['set-cookie'] as unknown as string[])
        .find((c) => c.startsWith('refresh_token='))!
        .split(';')[0]!;
    const refresh = (cookie: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);

    it('keeps a new sign-in alive when a device signed out everywhere comes back', async () => {
      const oldDevice = cookieOf(await signIn(app, 'asha@example.com'));
      await call(patient, 'post', '/auth/logout-all').expect(204);
      await new Promise((done) => setTimeout(done, 1100)); // tokens are dated to the second
      const now = cookieOf(await signIn(app, 'asha@example.com'));
      await refresh(oldDevice).expect(401);
      await refresh(now).expect(200);
    });

    it('does not tell which emails belong to patients', async () => {
      const login = (email: string) =>
        request(app).post('/api/v1/auth/admin/login').send({ email, password: 'wrong-password' });
      const known = await login('asha@example.com').expect(401);
      const unknown = await login('nobody@example.com').expect(401);
      expect(known.body.error.message).toBe(unknown.body.error.message);
    });

    it('sends one code when asked twice at the same moment', async () => {
      const mobile = newMobile();
      const ask = () => request(app).post('/api/v1/auth/otp/request').send({ mobile });
      const statuses = (await Promise.all([ask(), ask(), ask()])).map((r) => r.status).sort();
      expect(statuses).toEqual([200, 429, 429]);
      await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ mobile, code: await requestCode(app, mobile) })
        .expect(200);
    });
  });

  it('clears optional fields when they are saved empty', async () => {
    const before = (await call(admin, 'get', `/doctors/${doctorId}`).expect(200)).body.data;
    const filled = { email: 'doc@example.com', phone: '9876543210', specialization: 'Heart', bio: 'About' };
    await call(admin, 'patch', `/doctors/${doctorId}`, filled).expect(200);
    const empty = { email: '', phone: '', specialization: '', bio: '' };
    const cleared = (await call(admin, 'patch', `/doctors/${doctorId}`, empty).expect(200)).body.data;
    for (const key of Object.keys(empty)) expect(cleared).not.toHaveProperty(key);
    expect(cleared.name).toBe(before.name);
    await call(admin, 'patch', `/doctors/${doctorId}`, { consultationFee: 100_001 }).expect(422);

    const texts = { description: 'Blood cells', sampleType: 'Blood', preparation: 'None' };
    await call(admin, 'patch', `/diagnostics/tests/${cbc}`, { ...texts, fastingHours: 8 }).expect(200);
    const test = (
      await call(admin, 'patch', `/diagnostics/tests/${cbc}`, {
        description: '',
        sampleType: '',
        preparation: '',
        fastingHours: null,
      }).expect(200)
    ).body.data;
    for (const key of [...Object.keys(texts), 'fastingHours']) expect(test).not.toHaveProperty(key);

    const roleId = await make('/roles', { name: 'Accountant', permissions: ['payments.view'] });
    const staff = await make('/staff', {
      name: 'Riya Desk',
      email: 'riya@example.com',
      password: 'a-long-password',
      roleId,
      phone: '9876543211',
    });
    const updated = await call(admin, 'patch', `/staff/${staff}`, { phone: '' }).expect(200);
    expect(updated.body.data).not.toHaveProperty('phone');
  });

  it('takes the longest fasting of its tests when a package has no time of its own', async () => {
    const second = await make('/diagnostics/tests', {
      name: 'Lipid Profile',
      code: 'LIPID-R',
      category: 'Pathology',
      turnaroundHours: 24,
      price: 700,
      fastingHours: 10,
      branchIds: [branchId],
    });
    const pkg = await make('/diagnostics/tests', {
      name: 'Heart check',
      code: 'HEART-R',
      category: 'Health packages',
      price: 900,
      isPackage: true,
      fastingHours: 14,
      branchIds: [branchId],
      includedTestIds: [cbc, second],
    });
    const saved = await call(admin, 'patch', `/diagnostics/tests/${pkg}`, { fastingHours: null }).expect(200);
    expect(saved.body.data.fastingHours).toBe(10);
  });

  it('answers 400 and 413, not 500, to addresses and bodies that cannot be read', async () => {
    await request(app).get('/api/v1/blogs/%E0%A4%A').expect(400);
    const big = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ mobile: 'x'.repeat(1_500_000) })
      .expect(413);
    expect(big.body.error.message).toMatch(/too large/);
  });
});
