import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalDateTime, hospitalToday } from '../../src/core/time/hospital-time.js';
import { labOrderService } from '../../src/modules/lab-orders/index.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { LabOrderModel } from '../../src/modules/lab-orders/lab-order.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';
import { payInApp } from '../helpers/pay.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch' | 'delete';
const PDF = Buffer.from('%PDF-1.4\n% test report\n');

/**
 * Lab tests booked for a hospital visit, on their own: a day and a window in it (the fasting
 * morning or any time in lab hours) instead of a doctor's time, paid online, checked in at the
 * desk into the lab's queue only, and valid for the lab validity days after the day before
 * they expire. The patient is told when the report is uploaded.
 */
describe('lab tests at the hospital, booked on their own', () => {
  let admin: Who;
  let patient: Who;
  let desk: Who;
  let branchId: string;
  let cbc: string;
  let sugar: string;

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
  const book = async (testIds: string[], extra: object = {}) => {
    const res = await call(patient, 'post', '/diagnostics/orders', {
      branchId,
      testIds,
      date: tomorrow,
      ...extra,
    });
    expect(res.status).toBe(201);
    await payInApp(app, patient.token, 'lab_order', res.body.data.id);
    return (await call(patient, 'get', `/diagnostics/orders/${res.body.data.id}`).expect(200)).body.data;
  };
  /** As if the patient had booked for `daysAgo` days back, with the validity of then. */
  const bookedFor = (id: string, daysAgo: number, validDays = 2) => {
    const date = addHospitalDays(hospitalToday(), -daysAgo);
    return LabOrderModel.updateOne({ _id: id }, { date, validUntil: addHospitalDays(date, validDays) });
  };

  beforeEach(async () => {
    const passwordHash = await hashPassword('password123');
    await UserModel.create({ name: 'Root Admin', email: 'root@example.com', role: 'admin', passwordHash });
    admin = await login('root@example.com');
    const mobile = newMobile();
    await UserModel.create({
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: 'patient',
      mobile,
      phone: mobile,
    });
    patient = await login('asha@example.com');
    branchId = await make('/branches', {
      name: 'Main',
      code: 'MAIN',
      address: '12 MG Road',
      city: 'Pune',
      phone: '+91 20 1234 5678',
    });
    const test = (name: string, code: string, extra: object = {}) =>
      make('/diagnostics/tests', {
        name,
        code,
        category: 'Pathology',
        price: 400,
        branchIds: [branchId],
        turnaroundHours: 24,
        ...extra,
      });
    cbc = await test('Complete Blood Count', 'CBC');
    sugar = await test('Fasting Blood Sugar', 'FBS', { fastingHours: 10 });
    const deskRole = await make('/roles', { name: 'Receptionist', permissions: ['front_desk.use'] });
    await make('/staff', {
      name: 'Riya Desk',
      email: 'desk@example.com',
      password: 'password123',
      roleId: deskRole,
      branchId,
    });
    desk = await login('desk@example.com');
  });

  it('takes a window in the day instead of a time, and is valid for the lab validity days', async () => {
    const fasting = await book([sugar, cbc]);
    expect(fasting).toMatchObject({
      status: 'ordered',
      paymentStatus: 'paid',
      collectionWindow: 'fasting_morning', // a test needs fasting
      validUntil: addHospitalDays(tomorrow, 2), // the default 2 days
    });
    const anytime = await book([cbc]);
    // The invoice of each booking, found by the booking
    const paid = await call(patient, 'get', `/payments/mine?referenceId=${fasting.id}`).expect(200);
    expect(paid.body.data).toHaveLength(1);
    expect(paid.body.data[0]).toMatchObject({
      purpose: 'lab_order',
      referenceId: fasting.id,
      receiptNo: expect.any(String),
    });
    expect(anytime.collectionWindow).toBe('anytime');
    expect((await book([sugar], { collectionWindow: 'anytime' })).collectionWindow).toBe('anytime');

    // The admin changes the rules: new bookings follow them, older ones keep theirs.
    await call(admin, 'patch', '/settings', { labValidityDays: 0 }).expect(200);
    expect((await book([cbc])).validUntil).toBe(tomorrow);
    expect(
      (await call(patient, 'get', `/diagnostics/orders/${anytime.id}`).expect(200)).body.data.validUntil,
    ).toBe(addHospitalDays(tomorrow, 2));
    await call(admin, 'patch', '/settings', { fastingWindowEndsAt: '20:00' }).expect(400); // after closing
    const hours = await call(admin, 'patch', '/settings', {
      labOpensAt: '06:30',
      fastingWindowEndsAt: '09:30',
    }).expect(200);
    expect(hours.body.data).toMatchObject({
      labOpensAt: '06:30',
      fastingWindowEndsAt: '09:30',
      labClosesAt: '19:00',
    });
  });

  it('checks a late patient in within the validity days, and lets the booking expire after them', async () => {
    const late = await book([cbc]);
    await bookedFor(late.id, 1); // yesterday: still valid until tomorrow
    const found = (await call(desk, 'get', `/front-desk/today?search=${late.orderNo}`).expect(200)).body.data
      .arrivals;
    expect(found[0].lab).toMatchObject({
      state: 'expected',
      canCheckIn: true,
      validUntil: addHospitalDays(hospitalToday(), 1),
    });
    await call(desk, 'post', `/front-desk/arrivals/${late.id}/check-in`).expect(200);
    const queue = (await call(admin, 'get', `/bookings/lab-queue?branchId=${branchId}`).expect(200)).body
      .data;
    expect(queue.tickets.find((t: { orderId: string }) => t.orderId === late.id)).toMatchObject({
      state: 'waiting',
      ticketNo: 1,
      collectionWindow: 'anytime',
    });

    const gone = await book([cbc]);
    await bookedFor(gone.id, 3); // valid until yesterday
    const order = (await call(patient, 'get', `/diagnostics/orders/${gone.id}`).expect(200)).body.data;
    expect(order).toMatchObject({ status: 'expired', paymentStatus: 'paid', expiredAt: expect.any(String) });
    expect(order.validUntil).toBeUndefined();
    // Not at the desk any more, and nothing more can happen to it
    expect(
      (await call(desk, 'get', `/front-desk/today?search=${gone.orderNo}`).expect(200)).body.data.arrivals,
    ).toEqual([]);
    await call(admin, 'patch', `/diagnostics/orders/${gone.id}/status`, {
      status: 'sample_collected',
    }).expect(400);
    await request(app)
      .post(`/api/v1/diagnostics/orders/${gone.id}/reports`)
      .set({ Authorization: `Bearer ${admin.token}` })
      .attach('file', PDF, 'report.pdf')
      .expect(400);
    // What was paid stays paid (as for a missed appointment): nothing to pay again, no refund
    const payable = await call(
      patient,
      'get',
      `/payments/payable?purpose=lab_order&referenceId=${gone.id}`,
    ).expect(200);
    expect(payable.body.data).toMatchObject({ payable: false, reason: 'This order is already paid' });
  });

  it('reminds a paid patient before the booking expires, then refunds the share the hospital set', async () => {
    const o = await book([cbc]);
    // The sweep runs in lab hours (a 10 AM run, today).
    const sweep = () => labOrderService.sweep(hospitalDateTime(hospitalToday(), '10:00'));
    const messages = async (event: string) =>
      InboxModel.find({ userId: patient.id, event }).lean();

    await bookedFor(o.id, 1); // missed yesterday, valid until tomorrow
    await sweep();
    await sweep(); // once only
    const stillValid = await messages('lab_order.still_valid');
    expect(stillValid).toHaveLength(1);
    expect(stillValid[0]!.body).toMatch(/still valid until/);
    expect(stillValid[0]!.body).toMatch(/the amount paid is not refunded/); // the rule, said up front
    expect(stillValid[0]!.link).toBe(`/my-reports?order=${o.id}`);

    await bookedFor(o.id, 2); // today is the last valid day
    await call(admin, 'patch', '/settings', { labExpiryRefundPercent: 50 }).expect(200);
    await sweep();
    await sweep();
    const lastDay = await messages('lab_order.last_day');
    expect(lastDay).toHaveLength(1);
    expect(lastDay[0]!.body).toMatch(/last day.*50% of what you paid is refunded/s);

    await bookedFor(o.id, 3); // valid until yesterday
    await sweep();
    const order = (await call(patient, 'get', `/diagnostics/orders/${o.id}`).expect(200)).body.data;
    const half = Math.floor(o.total / 2);
    expect(order).toMatchObject({ status: 'expired', expiryRefund: half });
    const paid = (await call(patient, 'get', `/payments/mine?referenceId=${o.id}`).expect(200)).body.data;
    expect(paid[0].refunds).toEqual([expect.objectContaining({ amount: half })]);
    const expired = await messages('lab_order.expired');
    expect(expired).toHaveLength(1);
    expect(expired[0]!.body).toMatch(new RegExp(`₹${half} \\(50% of what was paid\\) is being refunded`));
    // Nothing is sent twice, and an unpaid booking is never reminded
    await sweep();
    expect(await messages('lab_order.expired')).toHaveLength(1);
  });

  it('tells the patient once when the report is uploaded, with a link to it', async () => {
    const o = await book([cbc]);
    await call(admin, 'patch', `/diagnostics/orders/${o.id}/status`, { status: 'sample_collected' }).expect(
      200,
    );
    await call(admin, 'patch', `/diagnostics/orders/${o.id}/status`, { status: 'processing' }).expect(200);
    const upload = (name: string) =>
      request(app)
        .post(`/api/v1/diagnostics/orders/${o.id}/reports`)
        .set({ Authorization: `Bearer ${admin.token}` })
        .attach('file', PDF, name)
        .expect(201);
    expect((await upload('CBC.pdf')).body.data.status).toBe('report_ready');
    await upload('CBC page 2.pdf');

    const messages = await InboxModel.find({ userId: patient.id, event: 'lab_order.report_ready' }).lean();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      title: 'Lab report ready',
      link: `/my-reports?order=${o.id}`,
    });
    expect(String(messages[0]!.refId)).toBe(o.id);
    expect(messages[0]!.body).toContain(o.orderNo);
    expect(messages[0]!.body).toContain('Main');
    expect(messages[0]!.deliveries.map((d) => d.channel)).toContain('email');
  });
});
