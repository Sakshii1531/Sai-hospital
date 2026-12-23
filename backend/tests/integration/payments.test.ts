import { createHmac } from 'node:crypto';
import { rm } from 'node:fs/promises';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { paymentService } from '../../src/modules/payments/index.js';
import { PaymentModel } from '../../src/modules/payments/payment.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

// Same values as vitest.config.ts
const KEY_SECRET = 'test-razorpay-secret';
const WEBHOOK_SECRET = 'test-webhook-secret';

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const PDF = Buffer.from('%PDF-1.4\n% test report\n');

async function tokenFor(role: 'admin' | 'patient', email = `${role}@example.com`) {
  await UserModel.create({
    name: `${role} user`,
    email,
    role,
    passwordHash: await hashPassword('password123'),
  });
  const res = await signIn(app, email);
  return { token: res.body.data.accessToken as string, id: res.body.data.user.id as string };
}

const tomorrow = () => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Razorpay's Orders API, faked: returns an order for whatever amount was asked. */
function mockRazorpayOrders() {
  let n = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { amount: number; receipt: string };
    n += 1;
    return new Response(
      JSON.stringify({
        id: `order_test${n}`,
        amount: body.amount,
        currency: 'INR',
        receipt: body.receipt,
        status: 'created',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
}

const checkoutSignature = (orderId: string, paymentId: string) =>
  createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

describe('payments, memberships and lab orders', () => {
  let admin: string;
  let patient: { token: string; id: string };
  let branchId: string;
  let doctorId: string;
  let planId: string;
  let testIds: string[];

  beforeEach(async () => {
    admin = (await tokenFor('admin')).token;
    patient = await tokenFor('patient');
    mockRazorpayOrders();

    branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin))
        .send({ name: 'Main', code: 'MAIN', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
    ).body.data.id;
    const departmentId = (
      await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'General' })
    ).body.data.id;
    doctorId = (
      await request(app)
        .post('/api/v1/doctors')
        .set(as(admin))
        .send({
          name: 'Dr. Asha Rao',
          branchId,
          departmentId,
          qualification: 'MBBS',
          experienceYears: 5,
          consultationFee: 500,
          slotMinutes: 15,
          schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
        })
    ).body.data.id;
    planId = (
      await request(app)
        .post('/api/v1/memberships/plans')
        .set(as(admin))
        .send({
          name: 'Gold',
          price: 1999,
          validityDays: 365,
          benefits: [
            { key: 'consultation_discount', type: 'percent', value: 20 },
            { key: 'diagnostics_discount', type: 'flat', value: 150 },
            { key: 'free_consultations', value: 1 },
            { key: 'free_health_checkups', value: 1 },
            { key: 'priority_appointments' },
          ],
        })
    ).body.data.id;
    testIds = await Promise.all(
      [
        { name: 'Complete blood count', code: 'CBC', price: 400 },
        { name: 'Lipid profile', code: 'LIPID', price: 600 },
      ].map(
        async (t) =>
          (
            await request(app)
              .post('/api/v1/diagnostics/tests')
              .set(as(admin))
              .send({ ...t, category: 'Pathology', turnaroundHours: 12, branchIds: [branchId] })
          ).body.data.id as string,
      ),
    );
  });

  afterEach(() => vi.restoreAllMocks());
  afterAll(() => rm('tests/.uploads', { recursive: true, force: true }));

  /** Booked in the app: held until paid online. */
  const book = (time: string) =>
    request(app)
      .post('/api/v1/appointments')
      .set(as(patient.token))
      .send({ doctorId, date: tomorrow(), time });
  /** Booked by the hospital for the patient (a phone call): confirmed, paid at the counter or online. */
  const bookAtDesk = (time: string) =>
    request(app)
      .post('/api/v1/appointments')
      .set(as(admin))
      .send({ patientId: patient.id, doctorId, date: tomorrow(), time });

  it('sells a membership online and applies its benefits to bookings', async () => {
    const config = await request(app).get('/api/v1/payments/config').set(as(patient.token)).expect(200);
    expect(config.body.data).toEqual({
      onlineEnabled: true,
      gateway: 'razorpay',
      razorpayKeyId: 'rzp_test_dummykey',
    });

    const membership = await request(app)
      .post('/api/v1/memberships/purchase')
      .set(as(patient.token))
      .send({ planId })
      .expect(201);
    expect(membership.body.data.status).toBe('pending');

    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'membership', referenceId: membership.body.data.id })
      .expect(201);
    expect(checkout.body.data).toMatchObject({ amountPaise: 199900, currency: 'INR' });
    const orderId = checkout.body.data.razorpayOrderId as string;

    // A forged confirmation is rejected
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({ razorpayOrderId: orderId, razorpayPaymentId: 'pay_1', razorpaySignature: 'a'.repeat(64) })
      .expect(400);

    const verified = await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_1',
        razorpaySignature: checkoutSignature(orderId, 'pay_1'),
      })
      .expect(200);
    expect(verified.body.data).toMatchObject({ status: 'paid', method: 'online', amount: 1999 });

    const mine = await request(app).get('/api/v1/memberships/mine').set(as(patient.token)).expect(200);
    expect(mine.body.data[0]).toMatchObject({ status: 'active', freeConsultationsLeft: 1 });

    // Buying again while one is active is an early renewal: it waits for payment, and once paid
    // starts when this one ends (memberships.test.ts); the running one keeps applying meanwhile.
    const renewal = await request(app)
      .post('/api/v1/memberships/purchase')
      .set(as(patient.token))
      .send({ planId })
      .expect(201);
    expect(renewal.body.data.status).toBe('pending');

    // 1st booking uses the free consultation; cancelling gives it back
    const free = await book('09:00').expect(201);
    expect(free.body.data).toMatchObject({
      fee: 0,
      discount: 500,
      freeConsultation: true,
      priority: true,
      paymentStatus: 'waived',
    });
    await request(app)
      .post(`/api/v1/appointments/${free.body.data.id}/cancel`)
      .set(as(patient.token))
      .expect(200);
    const again = await book('09:15').expect(201);
    expect(again.body.data.freeConsultation).toBe(true);

    // Then the 20% discount applies
    const discounted = await book('09:30').expect(201);
    expect(discounted.body.data).toMatchObject({
      baseFee: 500,
      discount: 100,
      fee: 400,
      paymentStatus: 'unpaid',
    });
  });

  it('takes payments on the mock gateway when Razorpay is not configured', async () => {
    const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };
    env.RAZORPAY_KEY_ID = undefined;
    env.RAZORPAY_KEY_SECRET = undefined;
    try {
      const config = await request(app).get('/api/v1/payments/config').expect(200);
      expect(config.body.data).toMatchObject({ onlineEnabled: true, gateway: 'mock' });

      const appointment = (await book('11:00').expect(201)).body.data;
      const item = { purpose: 'appointment', referenceId: appointment.id };
      const payable = await request(app)
        .get('/api/v1/payments/payable')
        .query(item)
        .set(as(patient.token))
        .expect(200);
      expect(payable.body.data).toMatchObject({ amount: 500, payable: true });

      // A failed attempt leaves the visit unpaid; the patient can try again
      const first = (
        await request(app).post('/api/v1/payments/checkout').set(as(patient.token)).send(item).expect(201)
      ).body.data;
      expect(first).toMatchObject({ gateway: 'mock', amountPaise: 50000 });
      expect(fetch).not.toHaveBeenCalled(); // no call to Razorpay
      await request(app)
        .post(`/api/v1/payments/mock/${first.paymentId}/complete`)
        .set(as(admin))
        .send({ outcome: 'failure' })
        .expect(403);
      const failed = await request(app)
        .post(`/api/v1/payments/mock/${first.paymentId}/complete`)
        .set(as(patient.token))
        .send({ outcome: 'failure' })
        .expect(200);
      expect(failed.body.data.status).toBe('failed');
      await request(app)
        .post(`/api/v1/payments/mock/${first.paymentId}/complete`)
        .set(as(patient.token))
        .send({ outcome: 'success' })
        .expect(409);

      const second = (
        await request(app).post('/api/v1/payments/checkout').set(as(patient.token)).send(item).expect(201)
      ).body.data;
      const paid = await request(app)
        .post(`/api/v1/payments/mock/${second.paymentId}/complete`)
        .set(as(patient.token))
        .send({ outcome: 'success' })
        .expect(200);
      expect(paid.body.data).toMatchObject({ status: 'paid', method: 'online', amount: 500 });

      const mine = await request(app)
        .get(`/api/v1/payments/mine/${second.paymentId}`)
        .set(as(patient.token))
        .expect(200);
      expect(mine.body.data.receiptNo).toMatch(/^INV\/\d{2}-\d{2}\/\d{4}$/);
      const after = await request(app)
        .get('/api/v1/payments/payable')
        .query(item)
        .set(as(patient.token))
        .expect(200);
      expect(after.body.data).toMatchObject({ payable: false, reason: 'This appointment is already paid' });

      // Another patient can't see or complete it
      const other = await tokenFor('patient', 'other@example.com');
      await request(app).get(`/api/v1/payments/mine/${second.paymentId}`).set(as(other.token)).expect(404);
      await request(app).get('/api/v1/payments/payable').query(item).set(as(other.token)).expect(404);
    } finally {
      env.RAZORPAY_KEY_ID = keys.id;
      env.RAZORPAY_KEY_SECRET = keys.secret;
    }
  });

  it('refuses the mock gateway when Razorpay is configured', async () => {
    const appointment = (await book('11:15').expect(201)).body.data;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);
    expect(checkout.body.data.gateway).toBe('razorpay');
    await request(app)
      .post(`/api/v1/payments/mock/${checkout.body.data.paymentId}/complete`)
      .set(as(patient.token))
      .send({ outcome: 'success' })
      .expect(400);
  });

  it('takes counter payments once, and never twice for the same item', async () => {
    const appointment = (await bookAtDesk('10:00').expect(201)).body.data;
    expect(appointment.fee).toBe(500);

    const paid = await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: appointment.id, method: 'cash' })
      .expect(201);
    expect(paid.body.data).toMatchObject({
      status: 'paid',
      method: 'cash',
      amount: 500,
      recordedBy: { name: 'admin user' },
    });
    expect(paid.body.data.receiptNo).toMatch(/^INV\/\d{2}-\d{2}\/\d{4}$/);

    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: appointment.id, method: 'upi' })
      .expect(400);
    await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(400);

    const after = await request(app).get(`/api/v1/appointments/${appointment.id}`).set(as(patient.token));
    expect(after.body.data.paymentStatus).toBe('paid');
    // Paid appointments are cancelled by the front desk (refund), not by the patient
    await request(app)
      .post(`/api/v1/appointments/${appointment.id}/cancel`)
      .set(as(patient.token))
      .expect(400);

    // Patients can only record payments through Razorpay
    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id, method: 'cash' })
      .expect(403);

    const revenue = await request(app).get('/api/v1/payments/revenue').set(as(admin)).expect(200);
    expect(revenue.body.data).toMatchObject({
      total: 500,
      count: 1,
      byMethod: { cash: 500 },
      byPurpose: { appointment: 500 },
    });
    const overview = await request(app).get('/api/v1/dashboard/overview').set(as(admin)).expect(200);
    expect(overview.body.data.revenueToday.total).toBe(500);
    expect(overview.body.data.kpis.revenueMonth).toBe(500);

    const receipts = await request(app).get('/api/v1/payments/mine').set(as(patient.token)).expect(200);
    expect(receipts.body.data).toHaveLength(1);
  });

  it('issues PDF receipts for paid payments only, to the patient and admins', async () => {
    const appointment = (await bookAtDesk('10:30').expect(201)).body.data;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);
    const pendingId = checkout.body.data.paymentId as string;
    // Not paid yet: no receipt
    await request(app).get(`/api/v1/payments/${pendingId}/receipt.pdf`).set(as(patient.token)).expect(400);

    const paid = await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: appointment.id, method: 'cash' })
      .expect(201);
    const { id, receiptNo } = paid.body.data as { id: string; receiptNo: string };
    // The abandoned online attempt used up no number: invoices run without gaps.
    expect(receiptNo).toMatch(/\/0001$/);

    const pdf = await request(app)
      .get(`/api/v1/payments/${id}/receipt.pdf`)
      .set(as(patient.token))
      .responseType('blob')
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toBe(
      `attachment; filename="invoice-${receiptNo.replaceAll('/', '-')}.pdf"`,
    );
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    await request(app).get(`/api/v1/payments/${id}/receipt.pdf`).set(as(admin)).expect(200);
    // Another patient can't see it
    const other = await tokenFor('patient', 'someone.else@example.com');
    await request(app).get(`/api/v1/payments/${id}/receipt.pdf`).set(as(other.token)).expect(404);
  });

  it('settles a payment from the Razorpay webhook when the browser never confirmed it', async () => {
    const appointment = (await book('10:30').expect(201)).body.data;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);

    const body = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_wh', order_id: checkout.body.data.razorpayOrderId } } },
    });
    const send = (signature: string) =>
      request(app)
        .post('/api/v1/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', signature)
        .send(body);

    await send('b'.repeat(64)).expect(400);
    await send(createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex')).expect(200);
    // Razorpay retries webhooks: a second delivery changes nothing
    await send(createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex')).expect(200);

    const after = await request(app).get(`/api/v1/appointments/${appointment.id}`).set(as(patient.token));
    expect(after.body.data.paymentStatus).toBe('paid');
    const payments = await request(app).get('/api/v1/payments?status=paid').set(as(admin));
    expect(payments.body.data).toHaveLength(1);
  });

  it('settles a payment by asking Razorpay when neither verify nor the webhook came', async () => {
    const appointment = (await book('10:45').expect(201)).body.data;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);
    const orderId = checkout.body.data.razorpayOrderId as string;

    // Razorpay's "payments of an order": one failed try, then the one that went through.
    const asked: string[] = [];
    vi.mocked(fetch).mockImplementation(async (url) => {
      asked.push(String(url));
      return Response.json({
        items: [
          { id: 'pay_fail', status: 'failed' },
          { id: 'pay_ok', status: 'captured' },
        ],
      });
    });

    // Too soon: the patient may still be in Checkout.
    expect(await paymentService.reconcile()).toEqual({ checked: 0, settled: 0, removed: 0 });
    const later = new Date(Date.now() + 15 * 60_000);
    expect(await paymentService.reconcile(later)).toEqual({ checked: 1, settled: 1, removed: 0 });
    expect(asked).toEqual([`https://api.razorpay.com/v1/orders/${orderId}/payments`]);

    const after = await request(app).get(`/api/v1/appointments/${appointment.id}`).set(as(patient.token));
    expect(after.body.data).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    // Settled now: the next run has nothing left to ask about.
    expect(await paymentService.reconcile(later)).toEqual({ checked: 0, settled: 0, removed: 0 });
  });

  it('reuses the open payment when "Pay" is pressed again, and deletes it once abandoned', async () => {
    const appointment = (await book('11:00').expect(201)).body.data;
    const checkout = () =>
      request(app)
        .post('/api/v1/payments/checkout')
        .set(as(patient.token))
        .send({ purpose: 'appointment', referenceId: appointment.id })
        .expect(201);
    const first = (await checkout()).body.data;
    const again = (await checkout()).body.data;
    expect(again).toMatchObject({
      paymentId: first.paymentId,
      razorpayOrderId: first.razorpayOrderId,
      amountPaise: 50000,
    });
    expect(fetch).toHaveBeenCalledTimes(1); // one Razorpay order
    expect(await PaymentModel.countDocuments()).toBe(1);

    // Two days on, nothing was paid: Razorpay is asked one last time, then the payment goes.
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ items: [{ id: 'pay_x', status: 'failed' }] }),
    );
    const later = new Date(Date.now() + 3 * 24 * 60 * 60_000);
    expect(await paymentService.reconcile(later)).toMatchObject({ removed: 1 });
    expect(await PaymentModel.countDocuments()).toBe(0);
  });

  it('keeps an abandoned payment Razorpay did take money for, and settles it', async () => {
    const appointment = (await book('11:15').expect(201)).body.data;
    await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ items: [{ id: 'pay_late', status: 'captured' }] }),
    );
    const later = new Date(Date.now() + 3 * 24 * 60 * 60_000);
    expect(await paymentService.reconcile(later)).toMatchObject({ removed: 0 });
    const kept = await PaymentModel.findOne().lean();
    expect(kept).toMatchObject({ status: 'paid', razorpayPaymentId: 'pay_late' });
  });

  it('dates a payment that arrived for an item already paid, so it shows in reports', async () => {
    const appointment = (await bookAtDesk('11:30').expect(201)).body.data;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: appointment.id })
      .expect(201);
    // Paid another way at the same moment, before the visit itself was marked paid.
    await PaymentModel.create({
      receiptNo: 'INV/TEST/0001',
      patientId: patient.id,
      purpose: 'appointment',
      referenceId: appointment.id,
      description: 'Paid at the counter',
      amount: 500,
      method: 'cash',
      status: 'paid',
      paidAt: new Date(),
    });
    const orderId = checkout.body.data.razorpayOrderId as string;
    const late = await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_dup',
        razorpaySignature: checkoutSignature(orderId, 'pay_dup'),
      })
      .expect(200);
    expect(late.body.data.status).toBe('refund_due');
    expect(late.body.data.paidAt).toEqual(expect.any(String));
  });

  it('gives bookings made at the same moment different tokens', async () => {
    const booked = await Promise.all(
      ['09:00', '09:15', '09:30', '09:45', '10:00'].map(
        async (time) => (await bookAtDesk(time).expect(201)).body.data,
      ),
    );
    expect(booked.map((a: { token: number }) => a.token).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5]);
  });

  it('runs a lab order from ordering to a paid, downloadable report', async () => {
    // Ordered by the hospital for the patient, so paid at the counter.
    const order = await request(app)
      .post('/api/v1/diagnostics/orders')
      .set(as(admin))
      .send({ patientId: patient.id, branchId, testIds, date: tomorrow() })
      .expect(201);
    expect(order.body.data).toMatchObject({ subtotal: 1000, discount: 0, total: 1000, status: 'ordered' });
    expect(order.body.data.orderNo).toMatch(/^LAB-\d{6}-[A-F0-9]{6}$/);
    const id = order.body.data.id as string;

    // Front desk moves it along and uploads the report; only real PDFs/images are accepted
    await request(app)
      .patch(`/api/v1/diagnostics/orders/${id}/status`)
      .set(as(admin))
      .send({ status: 'sample_collected' })
      .expect(200);
    await request(app)
      .post(`/api/v1/diagnostics/orders/${id}/reports`)
      .set(as(admin))
      .attach('file', Buffer.from('MZ not a pdf'), 'report.pdf')
      .expect(400);
    const uploaded = await request(app)
      .post(`/api/v1/diagnostics/orders/${id}/reports`)
      .set(as(admin))
      .attach('file', PDF, 'CBC report.pdf')
      .expect(201);
    expect(uploaded.body.data.status).toBe('report_ready');
    const reportId = uploaded.body.data.reports[0].id as string;

    // Unpaid: the patient sees that a report exists, but can't open it
    const unpaid = await request(app).get(`/api/v1/diagnostics/orders/${id}`).set(as(patient.token));
    expect(unpaid.body.data).toMatchObject({ reports: [], reportsLocked: true });
    await request(app)
      .get(`/api/v1/diagnostics/orders/${id}/reports/${reportId}/link`)
      .set(as(patient.token))
      .expect(403);
    const reportFile = (token: string) =>
      request(app).get(`/api/v1/diagnostics/orders/${id}/reports/${reportId}/file`).set(as(token));
    await reportFile(patient.token).expect(403);
    // Staff see it in the page, as it was uploaded.
    const shown = await reportFile(admin).responseType('blob').expect(200);
    expect(shown.headers['content-type']).toBe('application/pdf');
    expect(shown.headers['content-disposition']).toBe(`inline; filename*=UTF-8''CBC%20report.pdf`);
    expect(
      Buffer.from(shown.body as Buffer)
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');

    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'lab_order', referenceId: id, method: 'card' })
      .expect(201);

    const link = await request(app)
      .get(`/api/v1/diagnostics/orders/${id}/reports/${reportId}/link`)
      .set(as(patient.token))
      .expect(200);
    const url = new URL(link.body.data.url as string);
    const file = await request(app)
      .get(url.pathname + url.search)
      .expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(
      Buffer.from(file.body as Buffer)
        .subarray(0, 4)
        .toString(),
    ).toBe('%PDF');

    // A tampered link is useless
    url.searchParams.set('name', 'other.pdf');
    await request(app)
      .get(url.pathname + url.search)
      .expect(404);

    await reportFile(patient.token).expect(200); // paid now

    // Other patients can't see the order
    const other = await tokenFor('patient', 'other@example.com');
    await reportFile(other.token).expect(404);
    await request(app).get(`/api/v1/diagnostics/orders/${id}`).set(as(other.token)).expect(404);
  });

  it('applies the membership lab discount and rejects tests a branch does not offer', async () => {
    await request(app)
      .post('/api/v1/memberships')
      .set(as(admin))
      .send({ patientId: patient.id, planId, method: 'cash' })
      .expect(201);

    const order = await request(app)
      .post('/api/v1/diagnostics/orders')
      .set(as(patient.token))
      .send({ branchId, testIds, date: tomorrow() })
      .expect(201);
    // Flat ₹150 off the order
    expect(order.body.data).toMatchObject({ subtotal: 1000, discount: 150, total: 850 });

    const otherBranch = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin))
        .send({ name: 'East', code: 'EAST', address: '5 Ring Road', city: 'Pune', phone: '+91 20 9999 0000' })
    ).body.data.id;
    await request(app)
      .post('/api/v1/diagnostics/orders')
      .set(as(patient.token))
      .send({ branchId: otherBranch, testIds, date: tomorrow() })
      .expect(400);

    const members = await request(app).get('/api/v1/memberships?status=active').set(as(admin)).expect(200);
    expect(members.body.data).toHaveLength(1);
    expect(members.body.data[0]).toMatchObject({ freeCheckups: 1, freeCheckupsLeft: 1 });

    // The front desk redeems the one free health check-up; a second is refused
    const memberId = members.body.data[0].id as string;
    const used = await request(app)
      .post(`/api/v1/memberships/${memberId}/checkups`)
      .set(as(admin))
      .expect(200);
    expect(used.body.data.freeCheckupsLeft).toBe(0);
    await request(app).post(`/api/v1/memberships/${memberId}/checkups`).set(as(admin)).expect(400);
    await request(app).post(`/api/v1/memberships/${memberId}/checkups`).set(as(patient.token)).expect(403);
  });

  describe('combined bill for a doctor visit and lab tests', () => {
    const orderTests = (ids = testIds) =>
      request(app)
        .post('/api/v1/diagnostics/orders')
        .set(as(patient.token))
        .send({ branchId, testIds: ids, date: tomorrow() })
        .expect(201);
    const bill = (items: { purpose: string; referenceId: string }[], token = patient.token) =>
      request(app).post('/api/v1/payments/bills').set(as(token)).send({ items });
    const payable = (purpose: string, referenceId: string) =>
      request(app)
        .get('/api/v1/payments/payable')
        .query({ purpose, referenceId })
        .set(as(patient.token))
        .expect(200);
    const payOnline = async (purpose: string, referenceId: string, n: number) => {
      const checkout = await request(app)
        .post('/api/v1/payments/checkout')
        .set(as(patient.token))
        .send({ purpose, referenceId })
        .expect(201);
      const orderId = checkout.body.data.razorpayOrderId as string;
      return { checkout, orderId, paymentId: `pay_combined${n}` };
    };
    const verify = (orderId: string, paymentId: string) =>
      request(app)
        .post('/api/v1/payments/verify')
        .set(as(patient.token))
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: checkoutSignature(orderId, paymentId),
        })
        .expect(200);

    it('pays both with one payment and splits the money by kind in reports', async () => {
      const appointment = (await book('09:00').expect(201)).body.data;
      const order = (await orderTests()).body.data;

      const created = await bill([
        { purpose: 'appointment', referenceId: appointment.id },
        { purpose: 'lab_order', referenceId: order.id },
      ]).expect(201);
      expect(created.body.data.total).toBe(1500);
      const billId = created.body.data.id as string;

      const shown = (await payable('combined', billId)).body.data;
      expect(shown).toMatchObject({ amount: 1500, payable: true });
      expect(shown.parts).toHaveLength(2);
      expect(shown.lines.map((l: { amount: number }) => l.amount)).toEqual([500, 400, 600]);

      const { checkout, orderId, paymentId } = await payOnline('combined', billId, 1);
      expect(checkout.body.data.amountPaise).toBe(150000);
      const paid = await verify(orderId, paymentId);
      expect(paid.body.data).toMatchObject({ status: 'paid', purpose: 'combined', amount: 1500 });
      expect(paid.body.data.parts).toEqual([
        { purpose: 'appointment', referenceId: appointment.id, amount: 500 },
        { purpose: 'lab_order', referenceId: order.id, amount: 1000 },
      ]);
      // Confirming twice (verify, then the webhook) changes nothing.
      await verify(orderId, paymentId);
      expect(
        (await request(app).get(`/api/v1/payments/mine/${paid.body.data.id}`).set(as(patient.token))).body
          .data.status,
      ).toBe('paid');

      const visit = await request(app)
        .get(`/api/v1/appointments/${appointment.id}`)
        .set(as(patient.token))
        .expect(200);
      expect(visit.body.data.paymentStatus).toBe('paid');
      const tests = await request(app)
        .get(`/api/v1/diagnostics/orders/${order.id}`)
        .set(as(patient.token))
        .expect(200);
      expect(tests.body.data.paymentStatus).toBe('paid');

      // Neither can be paid again, on its own or in another bill.
      expect((await payable('appointment', appointment.id)).body.data.payable).toBe(false);
      expect((await payable('combined', billId)).body.data).toMatchObject({
        payable: false,
        reason: 'This bill is already paid',
      });
      await bill([
        { purpose: 'appointment', referenceId: appointment.id },
        { purpose: 'lab_order', referenceId: order.id },
      ]).expect(400);

      const revenue = await request(app).get('/api/v1/payments/revenue').set(as(admin)).expect(200);
      expect(revenue.body.data).toMatchObject({ total: 1500, count: 1 });
      expect(revenue.body.data.byPurpose).toMatchObject({ appointment: 500, lab_order: 1000, combined: 0 });
      const labPayments = await request(app)
        .get('/api/v1/payments?purpose=lab_order')
        .set(as(admin))
        .expect(200);
      expect(labPayments.body.data).toHaveLength(1);

      const receipt = await request(app)
        .get(`/api/v1/payments/${paid.body.data.id}/receipt.pdf`)
        .set(as(patient.token))
        .expect(200);
      expect(receipt.headers['content-type']).toBe('application/pdf');
    });

    it('only bills unpaid items of the patient, and copes with one being cancelled or paid meanwhile', async () => {
      // Booked by the hospital, so it can also be paid at the counter.
      const appointment = (await bookAtDesk('09:15').expect(201)).body.data;
      const order = (await orderTests([testIds[0]!])).body.data;
      const items = [
        { purpose: 'appointment', referenceId: appointment.id },
        { purpose: 'lab_order', referenceId: order.id },
      ];

      await bill([items[0]!]).expect(422);
      await bill([items[0]!, items[0]!]).expect(422);
      await bill([...items, { purpose: 'membership', referenceId: order.id }]).expect(422);
      const stranger = await tokenFor('patient', 'stranger@example.com');
      await bill(items, stranger.token).expect(404);

      // Cancelled after billing: the bill can't be paid, the rest can be paid on its own.
      const cancelled = (await bill(items).expect(201)).body.data.id as string;
      await request(app)
        .post(`/api/v1/diagnostics/orders/${order.id}/cancel`)
        .set(as(patient.token))
        .send({})
        .expect(200);
      const shown = (await payable('combined', cancelled)).body.data;
      expect(shown.payable).toBe(false);
      expect(shown.reason).toMatch(/cancelled.*Pay for the rest on its own/);
      expect(shown.parts.map((p: { payable: boolean }) => p.payable)).toEqual([true, false]);
      await request(app)
        .post('/api/v1/payments/checkout')
        .set(as(patient.token))
        .send({ purpose: 'combined', referenceId: cancelled })
        .expect(400);

      // Paid at the counter while the combined online payment is open: that payment becomes a refund.
      const order2 = (await orderTests([testIds[1]!])).body.data;
      const open = (await bill([items[0]!, { purpose: 'lab_order', referenceId: order2.id }]).expect(201))
        .body.data.id as string;
      const { orderId, paymentId } = await payOnline('combined', open, 2);
      await request(app)
        .post('/api/v1/payments/counter')
        .set(as(admin))
        .send({ purpose: 'appointment', referenceId: appointment.id, method: 'cash' })
        .expect(201);
      const late = await verify(orderId, paymentId);
      expect(late.body.data.status).toBe('refund_due');
      const tests = await request(app)
        .get(`/api/v1/diagnostics/orders/${order2.id}`)
        .set(as(patient.token))
        .expect(200);
      expect(tests.body.data.paymentStatus).toBe('unpaid');
    });

    it('lists doctors from several specialities at once', async () => {
      const cardiology = (
        await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'Cardiology' })
      ).body.data.id;
      const skin = (
        await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'Dermatology' })
      ).body.data.id;
      for (const [name, departmentId] of [
        ['Dr. Heart', cardiology],
        ['Dr. Skin', skin],
      ] as const) {
        await request(app)
          .post('/api/v1/doctors')
          .set(as(admin))
          .send({
            name,
            branchId,
            departmentId,
            qualification: 'MD',
            experienceYears: 8,
            consultationFee: 700,
            slotMinutes: 15,
            schedule: [{ day: 1, start: '09:00', end: '10:00' }],
          })
          .expect(201);
      }
      const both = await request(app).get(`/api/v1/doctors?departmentIds=${cardiology},${skin}`).expect(200);
      expect(both.body.data.map((d: { name: string }) => d.name).sort()).toEqual(['Dr. Heart', 'Dr. Skin']);
      const one = await request(app).get(`/api/v1/doctors?departmentIds=${skin}`).expect(200);
      expect(one.body.data).toHaveLength(1);
      await request(app).get('/api/v1/doctors?departmentIds=nope').expect(422);
    });
  });
});
