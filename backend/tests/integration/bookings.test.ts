import { rm } from 'node:fs/promises';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { razorpay } from '../../src/infra/razorpay.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { CombinedBookingModel } from '../../src/modules/bookings/booking.model.js';
import { bookingService } from '../../src/modules/bookings/booking.service.js';
import { LabOrderModel } from '../../src/modules/lab-orders/lab-order.model.js';
import { invoiceContext } from '../../src/modules/payments/payment.receipt.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';
import { payBillInApp, payInApp } from '../helpers/pay.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch' | 'delete';
interface Test {
  testId: string;
  cancelledAt?: string;
  refundAmount?: number;
  reportExpectedAt?: string;
}

const today = hospitalToday();
const tomorrow = addHospitalDays(today, 1);
const PDF = Buffer.from('%PDF-1.4\n% test report\n');
const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };

describe('a doctor visit and lab tests booked together', () => {
  let admin: Who;
  let patient: Who;
  let stranger: Who;
  let desk: Who;
  let doctor: Who;
  let lab: Who;
  let branchId: string;
  let otherBranchId: string;
  let doctorId: string;
  let otherDoctorId: string;
  /** 600 (fasting, 24 h), 400 (6 h), and 250 at the other branch only. */
  let cbc: string;
  let sugar: string;
  let elsewhere: string;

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

  const freeTime = async (withDoctor = doctorId, date = tomorrow) =>
    (
      (
        await call(patient, 'get', `/appointments/availability?doctorId=${withDoctor}&date=${date}`).expect(
          200,
        )
      ).body.data.slots as { time: string; available: boolean }[]
    ).find((s) => s.available)!.time;
  const visitInput = async (withDoctor = doctorId) => ({
    doctorId: withDoctor,
    date: tomorrow,
    time: await freeTime(withDoctor),
  });
  const book = (body: object, who = patient) => call(who, 'post', '/bookings', body);

  /**
   * A booking made before app bookings had to be paid first: confirmed, but unpaid. These still
   * complete as they always did, paid at the counter.
   */
  const bookedBeforePrepay = async (parts: { visitId?: string; orderId?: string }) => {
    const unhold = { $unset: { holdExpiresAt: 1 } };
    if (parts.visitId)
      await AppointmentModel.updateOne({ _id: parts.visitId }, { status: 'booked', ...unhold });
    if (parts.orderId)
      await LabOrderModel.updateOne({ _id: parts.orderId }, { status: 'ordered', ...unhold });
  };

  /**
   * A combined booking of both tests, as if for today: the visit `minutes` from now. Paid online as
   * the app now asks, or (`unpaid`) one made before that, left to pay at the counter.
   */
  const bookedForToday = async (minutes = 60, extra: object = {}, how: 'unpaid' | 'paid' = 'unpaid') => {
    const { body } = await book({
      appointment: await visitInput(),
      lab: { testIds: [cbc, sugar], date: today },
      ...extra,
    }).expect(201);
    const parts = { visitId: body.data.appointment.id as string, orderId: body.data.labOrder.id as string };
    if (how === 'paid')
      await payBillInApp(app, patient.token, [
        { purpose: 'appointment', referenceId: parts.visitId },
        { purpose: 'lab_order', referenceId: parts.orderId },
      ]);
    else await bookedBeforePrepay(parts);
    const startsAt = new Date(Date.now() + minutes * 60_000);
    await AppointmentModel.updateOne(
      { _id: body.data.appointment.id },
      { date: today, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
    return {
      id: body.data.id as string,
      no: body.data.bookingNo as string,
      visitId: body.data.appointment.id as string,
      orderId: body.data.labOrder.id as string,
    };
  };
  const booking = async (id: string) => (await call(patient, 'get', `/bookings/${id}`).expect(200)).body.data;
  const mine = async (scope = 'open') =>
    (await call(patient, 'get', `/bookings/mine?scope=${scope}`).expect(200)).body.data as {
      id: string;
      status: string;
    }[];
  const arrivals = async (search?: string) =>
    (
      await call(
        desk,
        'get',
        `/front-desk/today${search ? `?search=${encodeURIComponent(search)}` : ''}`,
      ).expect(200)
    ).body.data.arrivals;
  const atDesk = (id: string, action: string, body: object = {}) =>
    call(desk, 'post', `/front-desk/arrivals/${id}/${action}`, body);
  const labQueue = async (who = lab) => (await call(who, 'get', '/bookings/lab-queue').expect(200)).body.data;
  const opd = async () => (await call(doctor, 'get', '/appointments/my-day').expect(200)).body.data.board;
  const labStatus = (orderId: string, status: string) =>
    call(lab, 'patch', `/diagnostics/orders/${orderId}/status`, { status });
  const upload = (orderId: string) =>
    request(app)
      .post(`/api/v1/diagnostics/orders/${orderId}/reports`)
      .set({ Authorization: `Bearer ${lab.token}` })
      .attach('file', PDF, 'report.pdf');
  const finishVisit = (id: string) =>
    call(doctor, 'post', `/visits/${id}/finish`, {
      prescription: {
        diagnosis: 'Viral fever',
        medicines: [
          { name: 'Paracetamol 650', dosage: '1 tablet', frequency: 'Twice a day', duration: '3 days' },
        ],
      },
    });
  const bill = async (b: { visitId: string; orderId: string }) =>
    (
      await call(patient, 'post', '/payments/bills', {
        items: [
          { purpose: 'appointment', referenceId: b.visitId },
          { purpose: 'lab_order', referenceId: b.orderId },
        ],
      }).expect(201)
    ).body.data.id as string;
  const checkout = async (purpose: string, referenceId: string) =>
    (await call(patient, 'post', '/payments/checkout', { purpose, referenceId }).expect(201)).body.data
      .paymentId as string;
  const complete = (paymentId: string) =>
    call(patient, 'post', `/payments/mock/${paymentId}/complete`, { outcome: 'success' }).expect(200);
  const payOnline = async (b: { visitId: string; orderId: string }) => {
    const paymentId = await checkout('combined', await bill(b));
    await complete(paymentId);
    return paymentId;
  };
  const payment = async (id: string) =>
    (await call(patient, 'get', `/payments/mine/${id}`).expect(200)).body.data;

  beforeEach(async () => {
    // The built-in test gateway: no Razorpay keys.
    env.RAZORPAY_KEY_ID = undefined;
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
    stranger = await person('Someone Else', 'else@example.com');

    const branch = (name: string, code: string) =>
      make('/branches', { name, code, address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' });
    branchId = await branch('Main', 'MAIN');
    otherBranchId = await branch('City', 'CITY');
    const test = (name: string, code: string, price: number, at: string, extra: object) =>
      make('/diagnostics/tests', { name, code, category: 'Pathology', price, branchIds: [at], ...extra });
    cbc = await test('Complete Blood Count', 'CBC', 600, branchId, {
      turnaroundHours: 24,
      fastingHours: 8,
      sampleType: 'Blood',
    });
    sugar = await test('Blood Sugar', 'FBS', 400, branchId, { turnaroundHours: 6 });
    elsewhere = await test('Thyroid', 'TSH', 250, otherBranchId, { turnaroundHours: 12 });

    const departmentId = await make('/departments', { name: 'General Medicine' });
    const role = (name: string, permissions: string[]) => make('/roles', { name, permissions });
    const doctorRole = await role('Doctor', ['teleconsult.conduct']);
    const deskRole = await role('Receptionist', ['front_desk.use']);
    const labRole = await role('Lab', ['lab_orders.view', 'lab_orders.manage']);
    const staff = async (name: string, email: string, roleId: string, extra: object = {}) => {
      const id = await make('/staff', { name, email, password: 'password123', roleId, ...extra });
      return { id, who: await login(email) };
    };
    const doctorAccount = await staff('Dr. Meera Iyer', 'meera@example.com', doctorRole);
    doctor = doctorAccount.who;
    desk = (await staff('Riya Desk', 'desk@example.com', deskRole, { branchId })).who;
    lab = (await staff('Lata Lab', 'lab@example.com', labRole)).who;

    const makeDoctor = (name: string, at: string, userId?: string) =>
      make('/doctors', {
        name,
        branchId: at,
        departmentId,
        qualification: 'MBBS',
        experienceYears: 5,
        consultationFee: 500,
        slotMinutes: 20,
        schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
        ...(userId && { userId }),
      });
    doctorId = await makeDoctor('Dr. Meera Iyer', branchId, doctorAccount.id);
    otherDoctorId = await makeDoctor('Dr. Ravi Shah', otherBranchId);
  });

  afterEach(() => {
    env.RAZORPAY_KEY_ID = keys.id;
    env.RAZORPAY_KEY_SECRET = keys.secret;
    vi.restoreAllMocks();
  });
  afterAll(() => rm('tests/.uploads', { recursive: true, force: true }));

  describe('booking', () => {
    it('books both at once, and joins parts booked one after the other', async () => {
      const both = (
        await book({
          appointment: await visitInput(),
          lab: { testIds: [cbc, sugar], date: tomorrow },
        }).expect(201)
      ).body.data;
      // Booked in the app: held until it is paid for, in one payment.
      expect(both).toMatchObject({
        bookingNo: expect.stringMatching(/^BK-[2-9A-Z]{8}$/),
        status: 'upcoming',
        branch: { id: branchId },
        appointment: { status: 'pending_payment', combinedBookingId: both.id },
        labOrder: { status: 'pending_payment', total: 1000, combinedBookingId: both.id },
        money: { total: 1500, paid: 0, due: 1500, refunded: 0, refundPending: 0 },
        cancel: { appointment: { allowed: true, refund: 0 }, labOrder: { allowed: true, refund: 0 } },
      });
      await payBillInApp(app, patient.token, [
        { purpose: 'appointment', referenceId: both.appointment.id },
        { purpose: 'lab_order', referenceId: both.labOrder.id },
      ]);
      expect(await booking(both.id)).toMatchObject({
        appointment: { status: 'booked', paymentStatus: 'paid' },
        labOrder: { status: 'ordered', paymentStatus: 'paid' },
        money: { total: 1500, paid: 1500, due: 0 },
      });

      // Tests added to a visit, and a doctor added to tests.
      const visit = (await call(patient, 'post', '/appointments', await visitInput()).expect(201)).body.data;
      expect(visit.combinedBookingId).toBeUndefined();
      const added = await book({ appointmentId: visit.id, lab: { testIds: [sugar], date: tomorrow } }).expect(
        201,
      );
      expect(added.body.data.appointment.id).toBe(visit.id);
      const orderInput = { branchId, testIds: [cbc], date: tomorrow };
      const order = (await call(patient, 'post', '/diagnostics/orders', orderInput).expect(201)).body.data;
      const other = await book({ labOrderId: order.id, appointment: await visitInput() }).expect(201);
      expect(other.body.data.labOrder.id).toBe(order.id);

      expect(await mine()).toHaveLength(3);
      // Nothing is listed twice: the plain list can leave these out.
      const list = async (query: string) =>
        (await call(patient, 'get', `/appointments/mine${query}`).expect(200)).body.data;
      expect(await list('')).toHaveLength(3);
      expect(await list('?standalone=true')).toHaveLength(0);
    });

    it('books from the booking form: details, membership answer and lab window go to both parts', async () => {
      const planId = await make('/memberships/plans', {
        name: 'Care',
        price: 1000,
        validityDays: 365,
        benefits: [{ key: 'diagnostics_discount', type: 'percent', value: 10 }],
      });
      await call(admin, 'post', '/memberships', { planId, patientId: patient.id, method: 'cash' }).expect(
        201,
      );
      const intake = {
        name: 'Asha Rao',
        fatherName: 'Mohan Rao',
        age: 30,
        phone: '9876543210',
        address: '12 MG Road, Pune',
        illness: 'Fever for 3 days',
      };
      const lab = { testIds: [cbc], date: tomorrow, collectionWindow: 'anytime' };

      // "No" to the membership: neither part takes its benefit.
      const without = (
        await book({ intake, membership: 'none', appointment: await visitInput(), lab }).expect(201)
      ).body.data;
      expect(without.appointment.intake).toMatchObject({ fatherName: 'Mohan Rao', age: 30 });
      expect(without.labOrder).toMatchObject({
        intake: { illness: 'Fever for 3 days' },
        collectionWindow: 'anytime',
        subtotal: 600,
        total: 600,
      });

      // Checked: each part takes its own benefit (here only the tests have one).
      const memberNo = (await call(patient, 'get', '/memberships/mine').expect(200)).body.data[0].memberNo;
      const withIt = (
        await book({ intake, membership: memberNo, appointment: await visitInput(), lab }).expect(201)
      ).body.data;
      expect(withIt.labOrder).toMatchObject({ subtotal: 600, discount: 60, total: 540 });
    });

    it('pairs a video consultation with lab tests at any branch, paid once, kept off the reception', async () => {
      await call(admin, 'patch', `/doctors/${doctorId}`, { offersVideo: true }).expect(200);
      const order = (
        await call(patient, 'post', '/diagnostics/orders', {
          branchId: otherBranchId,
          testIds: [elsewhere],
          date: tomorrow,
        }).expect(201)
      ).body.data;
      const video = (
        await call(patient, 'post', '/teleconsult/consultations', {
          ...(await visitInput()),
          symptoms: 'Fever for 3 days',
        }).expect(201)
      ).body.data;
      const both = (await book({ appointmentId: video.appointment.id, labOrderId: order.id }).expect(201))
        .body.data;
      expect(both).toMatchObject({
        doctorAt: 'video',
        testsAt: 'lab',
        consultationId: video.id,
        branch: { id: otherBranchId },
        labOrder: { id: order.id },
        money: { due: video.appointment.fee + order.total },
      });
      await payBillInApp(app, patient.token, [
        { purpose: 'appointment', referenceId: video.appointment.id },
        { purpose: 'lab_order', referenceId: order.id },
      ]);
      expect((await booking(both.id)).money.due).toBe(0);
      // Not one arrival at the hospital: the reception and the lab see the tests alone.
      expect(await bookingService.findFor(order.id)).toBeNull();

      // Cancelling the call refunds it from the one payment.
      await call(patient, 'post', `/teleconsult/consultations/${video.id}/cancel`, {
        reason: 'Better now',
      }).expect(200);
      const call2 = (await call(patient, 'get', `/teleconsult/consultations/${video.id}`).expect(200)).body
        .data;
      expect(call2.refund?.status ?? 'none').not.toBe('failed');
    });

    it('refuses parts at different branches, for different people, or not bookable together', async () => {
      const visit = (await call(patient, 'post', '/appointments', await visitInput()).expect(201)).body.data;
      const lab1 = { testIds: [cbc], date: tomorrow };

      const otherBranch = await book({
        appointmentId: visit.id,
        lab: { testIds: [elsewhere], date: tomorrow },
      });
      expect(otherBranch.status).toBe(400);
      expect(otherBranch.body.error.message).toMatch(/not available at this branch/);
      const order = (await call(patient, 'post', '/diagnostics/orders', { branchId, ...lab1 }).expect(201))
        .body.data;
      const otherDoctor = await book({ labOrderId: order.id, appointment: await visitInput(otherDoctorId) });
      expect(otherDoctor.status).toBe(400);
      expect(otherDoctor.body.error.message).toMatch(/different branches/);
      await book({ appointment: await visitInput(), lab: lab1, branchId: otherBranchId }).expect(400);
      // Nor can they be put on one bill.
      const away = (
        await call(patient, 'post', '/diagnostics/orders', {
          branchId: otherBranchId,
          testIds: [elsewhere],
          date: tomorrow,
        }).expect(201)
      ).body.data;
      await call(patient, 'post', '/payments/bills', {
        items: [
          { purpose: 'appointment', referenceId: visit.id },
          { purpose: 'lab_order', referenceId: away.id },
        ],
      }).expect(400);
      // A video call has no branch to come to: it is paid with tests at any branch.
      await call(admin, 'patch', `/doctors/${doctorId}`, { offersVideo: true }).expect(200);
      const call1 = (
        await call(patient, 'post', '/teleconsult/consultations', {
          ...(await visitInput()),
          symptoms: 'Fever for 3 days',
        }).expect(201)
      ).body.data;
      await call(patient, 'post', '/payments/bills', {
        items: [
          { purpose: 'appointment', referenceId: call1.appointment.id },
          { purpose: 'lab_order', referenceId: away.id },
        ],
      }).expect(201);

      const child = await call(patient, 'post', '/family', { name: 'Mini Rao', relation: 'child' }).expect(
        201,
      );
      const forChild = { ...lab1, branchId, familyMemberId: child.body.data.id };
      const childOrder = (await call(patient, 'post', '/diagnostics/orders', forChild).expect(201)).body.data;
      await book({ appointmentId: visit.id, labOrderId: childOrder.id }).expect(400);
      await book({ appointmentId: visit.id, lab: lab1, familyMemberId: child.body.data.id }).expect(400);

      await book({ appointmentId: visit.id, lab: lab1 }, stranger).expect(404);
      await book({ appointmentId: visit.id }).expect(422); // no lab part
      await book({ appointmentId: visit.id, appointment: await visitInput(), lab: lab1 }).expect(422);
      await call(desk, 'post', '/bookings', { appointmentId: visit.id, lab: lab1 }).expect(403);

      // After all that the visit is still on its own, and can be grouped once only.
      expect(await CombinedBookingModel.countDocuments()).toBe(0);
      await book({ appointmentId: visit.id, labOrderId: order.id }).expect(201);
      await book({ appointmentId: visit.id, lab: lab1 }).expect(409);
      await book({ labOrderId: order.id, appointment: await visitInput() }).expect(409);
    });

    it('leaves nothing half-booked when one part fails, and lets go of one that was cut short', async () => {
      const taken = await visitInput();
      await call(stranger, 'post', '/appointments', taken).expect(201);
      const order = (
        await call(patient, 'post', '/diagnostics/orders', {
          branchId,
          testIds: [cbc],
          date: tomorrow,
        }).expect(201)
      ).body.data;
      await book({ labOrderId: order.id, appointment: taken }).expect(409);
      const alone = await call(patient, 'get', `/diagnostics/orders/${order.id}`).expect(200);
      expect(alone.body.data).toMatchObject({ status: 'pending_payment' });
      expect(alone.body.data.combinedBookingId).toBeUndefined();

      // The slot is given back when the tests can't be booked (a date that is too far away).
      const slot = await visitInput();
      const tooFar = { testIds: [cbc], date: addHospitalDays(today, 90) };
      await book({ appointment: slot, lab: tooFar }).expect(400);
      expect(await CombinedBookingModel.countDocuments()).toBe(0);
      await call(stranger, 'post', '/appointments', slot).expect(201);

      // The server stopped in between: the pair was reserved, the visit never booked.
      const half = await CombinedBookingModel.create({
        bookingNo: 'BK-HALFMADE',
        patientId: patient.id,
        branchId,
        appointmentId: '64b000000000000000000001',
        labOrderId: order.id,
      });
      await LabOrderModel.updateOne({ _id: order.id }, { combinedBookingId: half._id });
      await book({ labOrderId: order.id, appointment: await visitInput() }).expect(409); // still being made
      await CombinedBookingModel.collection.updateOne(
        { _id: half._id },
        { $set: { createdAt: new Date(Date.now() - 120_000) } },
      );
      await book({ labOrderId: order.id, appointment: await visitInput() }).expect(201);
    });

    it('books for a family member, with both parts under their name', async () => {
      const child = (
        await call(patient, 'post', '/family', { name: 'Mini Rao', relation: 'child' }).expect(201)
      ).body.data;
      const b = await bookedForToday(60, { familyMemberId: child.id });
      expect((await booking(b.id)).forMember.name).toBe('Mini Rao');
      expect((await arrivals('mini'))[0]).toMatchObject({ name: 'Mini Rao', bookedUnder: 'Asha Rao' });
      await atDesk(b.id, 'check-in').expect(200);
      expect((await labQueue()).tickets[0].name).toBe('Mini Rao');
      await call(patient, 'get', `/bookings/${b.id}`).expect(200);
      await call(stranger, 'get', `/bookings/${b.id}`).expect(404);
    });
  });

  describe('at the hospital', () => {
    it('shows one arrival with everything in it, found by any number on the booking', async () => {
      const b = await bookedForToday();
      const details = await booking(b.id);
      const [arrival, ...more] = await arrivals();
      expect(more).toHaveLength(0);
      expect(arrival).toMatchObject({
        id: b.id,
        kind: 'combined',
        bookingNo: b.no,
        state: 'expected',
        due: 1500,
        canCheckIn: true,
        visit: { id: b.visitId, doctor: { name: 'Dr. Meera Iyer' }, state: 'expected', fee: 500 },
        lab: { id: b.orderId, tests: 2, fastingHours: 8, state: 'expected', total: 1000 },
      });
      expect(JSON.stringify(arrival)).not.toMatch(/Blood|CBC/); // not which tests

      for (const search of [
        b.no,
        b.no.toLowerCase(),
        b.no.slice(3),
        details.appointment.bookingNo,
        details.labOrder.orderNo,
        'asha',
      ])
        expect(
          (await arrivals(search)).map((a: { id: string }) => a.id),
          search,
        ).toEqual([b.id]);
      expect(await arrivals('BK-ZZZZZZZZ')).toHaveLength(0);
    });

    it('one click checks in for both: doctor queue and lab queue', async () => {
      const b = await bookedForToday(60, {}, 'paid');
      expect((await arrivals())[0]).toMatchObject({ id: b.id, due: 0, canCheckIn: true });
      expect((await labQueue()).summary).toEqual({ waiting: 0, expected: 1, collected: 0, reportReady: 0 });

      const checkedIn = (await atDesk(b.id, 'check-in').expect(200)).body.data;
      expect(checkedIn).toMatchObject({
        state: 'here',
        canCheckIn: false,
        visit: { state: 'waiting' },
        lab: { state: 'waiting', ticketNo: 1 },
      });
      expect((await opd()).nextId).toBe(b.visitId);
      const queue = await labQueue();
      expect(queue.summary.waiting).toBe(1);
      expect(queue.tickets[0]).toMatchObject({
        orderId: b.orderId,
        ticketNo: 1,
        bookingNo: b.no,
        state: 'waiting',
        tests: [{ code: 'CBC', sampleType: 'Blood', fastingHours: 8 }, { code: 'FBS' }],
        doctorVisit: { state: 'waiting' },
      });
      expect((await booking(b.id)).status).toBe('in_progress');

      // Clicked again, or by two desks at once: same number, same queue.
      const again = await Promise.all([atDesk(b.id, 'check-in'), atDesk(b.id, 'check-in')]);
      for (const res of again) expect(res.body.data).toMatchObject({ state: 'here', lab: { ticketNo: 1 } });

      // The next one gets the next number, also when they only came for the lab.
      const alone = (
        await call(stranger, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date: today }).expect(
          201,
        )
      ).body.data;
      await payInApp(app, stranger.token, 'lab_order', alone.id);
      const next = (await atDesk(alone.id, 'check-in').expect(200)).body.data;
      expect(next).toMatchObject({ kind: 'lab', bookingNo: alone.orderNo, lab: { ticketNo: 2 } });
    });

    it('two desks clicking for the first time give one number and one place', async () => {
      const b = await bookedForToday();
      const both = await Promise.all([atDesk(b.id, 'check-in'), atDesk(b.id, 'check-in')]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      const { tickets } = await labQueue();
      expect(tickets).toHaveLength(1);
      expect((await opd()).entries).toHaveLength(1);
    });

    it('checks in one part alone, and the other later; each can be undone', async () => {
      const b = await bookedForToday();
      const forLab = (await atDesk(b.id, 'check-in', { parts: ['lab'] }).expect(200)).body.data;
      expect(forLab).toMatchObject({
        state: 'here',
        canCheckIn: true, // the doctor is still to come
        visit: { state: 'expected' },
        lab: { state: 'waiting' },
      });
      expect((await opd()).nextId).toBeNull();

      const rest = (await atDesk(b.id, 'check-in').expect(200)).body.data;
      expect(rest).toMatchObject({ visit: { state: 'waiting' }, lab: { ticketNo: 1 }, canCheckIn: false });

      const undone = (await atDesk(b.id, 'undo-check-in', { parts: ['visit'] }).expect(200)).body.data;
      expect(undone).toMatchObject({ visit: { state: 'expected' }, lab: { state: 'waiting' } });
      await atDesk(b.id, 'undo-check-in').expect(200);
      expect((await labQueue()).summary).toMatchObject({ waiting: 0, expected: 1 });
      await atDesk(b.id, 'undo-check-in').expect(400);

      await atDesk(b.id, 'check-in', { parts: ['visit'] }).expect(200);
      expect((await labQueue()).summary.waiting).toBe(0);
      await atDesk(b.id, 'check-in', { parts: ['nurse'] }).expect(422);
    });

    it('lab first, then the doctor', async () => {
      const b = await bookedForToday();
      await atDesk(b.id, 'check-in').expect(200);
      await labStatus(b.orderId, 'sample_collected').expect(200);
      // The doctor's queue hasn't moved, and the doctor sees that the sample is given.
      expect((await opd()).nextId).toBe(b.visitId);
      expect((await call(doctor, 'get', '/bookings/my-day').expect(200)).body.data).toEqual([
        { appointmentId: b.visitId, tests: 2, state: 'collected' },
      ]);
      expect((await arrivals())[0]).toMatchObject({
        state: 'here',
        partlyDone: true,
        visit: { state: 'waiting' },
        lab: { state: 'done' },
      });
      await atDesk(b.id, 'undo-check-in', { parts: ['lab'] }).expect(400); // the sample is taken

      await call(doctor, 'post', `/appointments/${b.visitId}/call`).expect(200);
      await finishVisit(b.visitId).expect(200);
      const waitingForReport = await booking(b.id);
      expect(waitingForReport).toMatchObject({
        status: 'partly_done',
        appointment: { status: 'completed', hasPrescription: true },
        labOrder: { status: 'sample_collected', sampleCollectedAt: expect.any(String) },
      });
      const { sampleCollectedAt, items } = waitingForReport.labOrder;
      const hours = (t: Test) =>
        (Date.parse(t.reportExpectedAt!) - Date.parse(sampleCollectedAt)) / 3_600_000;
      expect(items.map(hours)).toEqual([24, 6]);
      expect((await mine()).map((x) => x.id)).toEqual([b.id]); // still open

      await upload(b.orderId).expect(201);
      expect(await mine()).toHaveLength(0);
      expect((await mine('closed'))[0]).toMatchObject({ id: b.id, status: 'completed' });
    });

    it('doctor first, then the lab on another day', async () => {
      const b = await bookedForToday();
      await atDesk(b.id, 'check-in', { parts: ['visit'] }).expect(200);
      await call(doctor, 'post', `/appointments/${b.visitId}/call`).expect(200);
      await finishVisit(b.visitId).expect(200);
      expect((await booking(b.id)).status).toBe('partly_done');

      // They go home. Next day: still at the desk, with only the lab left to check in.
      const yesterday = addHospitalDays(today, -1);
      await AppointmentModel.updateOne({ _id: b.visitId }, { date: yesterday });
      await LabOrderModel.updateOne({ _id: b.orderId }, { date: yesterday });
      const [left] = await arrivals();
      expect(left).toMatchObject({
        id: b.id,
        state: 'expected',
        partlyDone: true,
        canCheckIn: true,
        visit: { state: 'done' },
        lab: { state: 'expected' },
      });
      expect((await mine()).map((x) => x.id)).toEqual([b.id]);
      const done = (await atDesk(b.id, 'check-in').expect(200)).body.data;
      expect(done).toMatchObject({ visit: { state: 'done' }, lab: { state: 'waiting', ticketNo: 1 } });

      // Left without giving the sample, back the day after: a new number in that day's queue.
      await LabOrderModel.updateOne({ _id: b.orderId }, { ticketDate: yesterday, ticketNo: 9 });
      expect((await arrivals())[0].lab.state).toBe('expected');
      expect((await atDesk(b.id, 'check-in').expect(200)).body.data.lab.ticketNo).toBe(2);
    });

    it('tests booked for another day are only done early when asked for', async () => {
      const { body } = await book({
        appointment: await visitInput(),
        lab: { testIds: [cbc], date: today },
      }).expect(201);
      const b = body.data;
      await payBillInApp(app, patient.token, [
        { purpose: 'appointment', referenceId: b.appointment.id },
        { purpose: 'lab_order', referenceId: b.labOrder.id },
      ]);
      // Fasting sample today, the doctor tomorrow.
      const arrival = (await atDesk(b.id, 'check-in').expect(200)).body.data;
      expect(arrival).toMatchObject({ visit: { state: 'expected' }, lab: { state: 'waiting' } });
      await atDesk(b.id, 'check-in', { parts: ['visit'] }).expect(400);

      const second = await bookedForToday();
      await LabOrderModel.updateOne({ _id: second.orderId }, { date: tomorrow });
      const checkedIn = (await atDesk(second.id, 'check-in').expect(200)).body.data;
      expect(checkedIn).toMatchObject({
        visit: { state: 'waiting' },
        lab: { state: 'expected', early: true },
      });
      const early = await atDesk(second.id, 'check-in', { parts: ['lab'] }).expect(200);
      expect(early.body.data.lab.state).toBe('waiting');
    });

    it('shows the lab one focused card per person: identity, tests, fasting and preparation, branch and payment', async () => {
      await call(admin, 'patch', `/diagnostics/tests/${cbc}`, {
        preparation: 'Drink water as usual.',
      }).expect(200);
      const child = (
        await call(patient, 'post', '/family', {
          name: 'Mini Rao',
          relation: 'child',
          dateOfBirth: '2016-01-01',
          gender: 'female',
        }).expect(201)
      ).body.data;
      const b = await bookedForToday(60, { familyMemberId: child.id }, 'paid');
      const card = async () =>
        (await call(lab, 'get', `/bookings/lab-queue/${b.orderId}`).expect(200)).body.data;

      expect(await card()).toMatchObject({
        orderId: b.orderId,
        bookingNo: b.no,
        person: { name: 'Mini Rao', gender: 'female', relation: 'child', age: expect.any(Number) },
        state: 'expected',
        date: today,
        tests: [
          {
            name: 'Complete Blood Count',
            sampleType: 'Blood',
            fastingHours: 8,
            preparation: 'Drink water as usual.',
            status: 'to_collect',
          },
          { name: 'Blood Sugar', status: 'to_collect' },
        ],
        fastingHours: 8,
        branch: { id: branchId, name: 'Main' },
        orderStatus: 'ordered',
        paymentStatus: 'paid',
        free: false,
      });
      const shown = await card();
      expect(shown.person.age).toBeGreaterThanOrEqual(9);
      // Nothing of the doctor visit, nor prices or bills.
      expect(Object.keys(shown).sort()).toEqual(
        [
          'orderId',
          'orderNo',
          'bookingNo',
          'person',
          'state',
          'date',
          'collectionWindow',
          'tests',
          'fastingHours',
          'branch',
          'orderStatus',
          'paymentStatus',
          'free',
        ].sort(),
      );
      expect(JSON.stringify(shown)).not.toMatch(/Meera|Viral|price|total|subtotal|amount/i);

      await atDesk(b.id, 'check-in', { parts: ['lab'] }).expect(200);
      expect(await card()).toMatchObject({ state: 'waiting', ticketNo: 1, checkedInAt: expect.any(String) });
      await call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${sugar}/cancel`, {}).expect(200);
      await labStatus(b.orderId, 'sample_collected').expect(200);
      expect((await card()).tests.map((t: { status: string }) => t.status)).toEqual([
        'collected',
        'cancelled',
      ]);

      // The lab's only: not the desk, doctor or patient; and not app orders still waiting for payment.
      for (const who of [desk, doctor, patient])
        await call(who, 'get', `/bookings/lab-queue/${b.orderId}`).expect(403);
      const unpaid = (
        await call(patient, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date: today }).expect(
          201,
        )
      ).body.data;
      await call(lab, 'get', `/bookings/lab-queue/${unpaid.id}`).expect(404);
      await call(lab, 'get', '/bookings/lab-queue/64b000000000000000000001').expect(404);
    });

    it('keeps each side to its own', async () => {
      const b = await bookedForToday();
      const paths = [`/bookings/${b.id}`, '/bookings/mine', '/bookings/lab-queue', '/bookings/my-day'];
      for (const path of paths) await call(desk, 'get', path).expect(403);
      await call(desk, 'get', `/diagnostics/orders/${b.orderId}`).expect(403);
      await call(desk, 'get', `/appointments/${b.visitId}`).expect(403);
      await labStatusAs(desk, b.orderId).expect(403);

      for (const path of [`/bookings/${b.id}`, '/bookings/my-day', '/front-desk/today'])
        await call(lab, 'get', path).expect(403);
      await call(lab, 'get', `/appointments/${b.visitId}`).expect(403);
      const ticket = JSON.stringify((await labQueue()).tickets[0]);
      expect(ticket).not.toMatch(/Meera/); // whose patient they are is not the lab's business

      for (const path of [`/bookings/${b.id}`, '/bookings/lab-queue', '/front-desk/today'])
        await call(doctor, 'get', path).expect(403);
      await labStatusAs(doctor, b.orderId).expect(403);
      await call(patient, 'get', '/bookings/lab-queue').expect(403);
      await call(patient, 'post', `/front-desk/arrivals/${b.id}/check-in`).expect(403);

      // Another branch's desk doesn't know the booking, by any of its ids.
      await call(admin, 'patch', `/staff/${desk.id}`, { branchId: otherBranchId }).expect(200);
      expect(await arrivals(b.no)).toHaveLength(0);
      for (const id of [b.id, b.visitId, b.orderId]) await atDesk(id, 'check-in').expect(404);
    });
    const labStatusAs = (who: Who, orderId: string) =>
      call(who, 'patch', `/diagnostics/orders/${orderId}/status`, { status: 'sample_collected' });

    it('takes one payment for both, with the tests unnamed on the invoice', async () => {
      const b = await bookedForToday();
      await call(desk, 'get', `/front-desk/arrivals/${b.id}/invoice.pdf`).expect(404);
      const paid = (await atDesk(b.id, 'payment', { method: 'cash' }).expect(200)).body.data;
      expect(paid).toMatchObject({ due: 0, visit: { payment: 'paid' }, lab: { payment: 'paid' } });
      await atDesk(b.id, 'payment', { method: 'cash' }).expect(409);
      for (const part of ['', '?part=visit', '?part=lab'])
        await call(desk, 'get', `/front-desk/arrivals/${b.id}/invoice.pdf${part}`).expect(200);
      const details = (await call(desk, 'get', `/front-desk/arrivals/${b.id}`).expect(200)).body.data;
      expect(details).toMatchObject({
        visitDetails: { paid: { together: true, takenBy: 'Riya Desk' } },
        labDetails: { subtotal: 1000, paid: { together: true } },
      });
      expect(JSON.stringify(details)).not.toMatch(/Blood|CBC/);

      // One part at a time works as well.
      const second = await bookedForToday();
      const one = await atDesk(second.id, 'payment', { method: 'upi', parts: ['lab'] }).expect(200);
      expect(one.body.data).toMatchObject({
        due: 500,
        visit: { payment: 'unpaid' },
        lab: { payment: 'paid' },
      });
    });
  });

  describe('cancelling a part', () => {
    it('one test: refunded online, the rest goes on, and the invoice still adds up', async () => {
      const b = await bookedForToday();
      const paymentId = await payOnline(b);
      expect((await booking(b.id)).cancel.tests[cbc]).toEqual({ allowed: true, refund: 600 });

      const cancel = (testId: string, who = patient) =>
        call(who, 'post', `/diagnostics/orders/${b.orderId}/tests/${testId}/cancel`, {
          reason: 'Done elsewhere',
        });
      await cancel(cbc, stranger).expect(404);
      await cancel(elsewhere).expect(404);
      const order = (await cancel(cbc).expect(200)).body.data;
      expect(order).toMatchObject({ status: 'ordered', paymentStatus: 'paid', subtotal: 400, total: 400 });
      expect(order.items[0]).toMatchObject({ cancelledAt: expect.any(String), refundAmount: 600 });
      await cancel(cbc).expect(400); // once only

      expect((await booking(b.id)).money).toMatchObject({
        total: 900,
        paid: 1500,
        refunded: 600,
        refundPending: 0,
        due: 0,
        refunds: [
          { amount: 600, status: 'done', label: 'Lab test · Complete Blood Count', method: 'online' },
        ],
        // Paid in one go: one invoice for both parts.
        invoices: [{ paymentId, receiptNo: expect.stringMatching(/^INV/) }],
      });
      const p = await payment(paymentId);
      expect(p).toMatchObject({ amount: 1500, refundedAmount: 600, status: 'paid' });
      // The lines are those that were paid for, and add up to it.
      const invoice = await invoiceContext(p);
      expect(invoice.items.map((i) => i.amount)).toEqual([500, 600, 400]);
      await call(patient, 'get', `/payments/${paymentId}/receipt.pdf`).expect(200);

      // The doctor part and the remaining test are untouched.
      const [arrival] = await arrivals();
      expect(arrival).toMatchObject({
        visit: { state: 'expected' },
        lab: { tests: 1, payment: 'paid' },
        due: 0,
      });
      await atDesk(b.id, 'check-in').expect(200);
      expect((await labQueue()).tickets[0].tests).toEqual([{ name: 'Blood Sugar', code: 'FBS' }]);

      // The last test takes the order with it: all the lab money is back, the visit goes ahead.
      expect((await cancel(sugar).expect(200)).body.data).toMatchObject({
        status: 'cancelled',
        paymentStatus: 'refunded',
      });
      const after = await booking(b.id);
      expect(after).toMatchObject({
        status: 'in_progress',
        appointment: { status: 'checked_in' },
        money: { total: 500, refunded: 1000, due: 0 },
      });
      expect((await labQueue()).tickets).toHaveLength(0);
    });

    it('only the doctor: the tests stay, the slot is free again, the fee comes back', async () => {
      const b = await bookedForToday();
      const paymentId = await payOnline(b);
      const visit = await call(patient, 'post', `/appointments/${b.visitId}/cancel`, {}).expect(200);
      expect(visit.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
      const after = await booking(b.id);
      expect(after).toMatchObject({
        status: 'partly_cancelled',
        labOrder: { status: 'ordered', paymentStatus: 'paid' },
        money: { total: 1000, paid: 1500, refunded: 500 },
        cancel: { appointment: { allowed: false, reason: 'Already cancelled' } },
      });
      expect((await payment(paymentId)).refunds).toHaveLength(1);
      const checkedIn = (await atDesk(b.id, 'check-in').expect(200)).body.data;
      expect(checkedIn).toMatchObject({ visit: { state: 'cancelled' }, lab: { state: 'waiting' } });
      await labStatus(b.orderId, 'sample_collected').expect(200);
      await upload(b.orderId).expect(201);
      expect((await booking(b.id)).status).toBe('completed');
      await call(patient, 'post', `/diagnostics/orders/${b.orderId}/cancel`, {}).expect(400);
    });

    it('both: the booking is cancelled and everything is refunded, once', async () => {
      const b = await bookedForToday();
      const paymentId = await payOnline(b);
      const cancelOrder = () => call(patient, 'post', `/diagnostics/orders/${b.orderId}/cancel`, {});
      const twice = await Promise.all([cancelOrder(), cancelOrder()]);
      expect(twice.map((r) => r.status).filter((s) => s === 200)).toHaveLength(1);
      await call(patient, 'post', `/appointments/${b.visitId}/cancel`, {}).expect(200);
      expect(await booking(b.id)).toMatchObject({
        status: 'cancelled',
        money: { total: 0, paid: 1500, refunded: 1500, due: 0 },
      });
      expect((await payment(paymentId)).refundedAmount).toBe(1500);
      await atDesk(b.id, 'check-in').expect(400);
      expect((await arrivals())[0]).toMatchObject({ state: 'cancelled', due: 0 });
    });

    it('two tests at the same moment: both amounts come back, never more', async () => {
      const b = await bookedForToday();
      await payOnline(b);
      await Promise.all(
        [cbc, sugar].map((t) =>
          call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${t}/cancel`, {}),
        ),
      );
      const after = await booking(b.id);
      expect(after.labOrder.status).toBe('cancelled');
      expect(after.money).toMatchObject({ refunded: 1000, total: 500 });
    });

    it('paid in cash: handed back at the desk, then marked', async () => {
      const b = await bookedForToday();
      await atDesk(b.id, 'payment', { method: 'cash' }).expect(200);
      await call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${sugar}/cancel`, {}).expect(200);
      expect((await booking(b.id)).money).toMatchObject({ refunded: 0, refundPending: 400 });
      const [arrival] = await arrivals();
      expect(arrival.refundDue).toBe(400);
      const open = (await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data;
      expect(open).toHaveLength(1);

      expect((await atDesk(b.id, 'refund').expect(200)).body.data.refundDue).toBe(0);
      await atDesk(b.id, 'refund').expect(409);
      expect((await booking(b.id)).money).toMatchObject({ refunded: 400, refundPending: 0 });
      await call(
        admin,
        'post',
        `/payments/${open[0].id}/refunds/${open[0].refunds[0].id}/complete`,
        {},
      ).expect(409);
      expect((await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data).toHaveLength(0);
      await call(lab, 'post', `/payments/${open[0].id}/refunds/${open[0].refunds[0].id}/retry`).expect(403);
    });

    it('before paying: only what is left is charged, also when the payment was already open', async () => {
      const b = await bookedForToday();
      await call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${sugar}/cancel`, {}).expect(200);
      expect((await booking(b.id)).money).toMatchObject({ total: 1100, due: 1100, refunds: [] });

      // Opened for 1100; then the visit is cancelled in another tab, then the payment goes through.
      const paymentId = await checkout('combined', await bill(b));
      await call(patient, 'post', `/appointments/${b.visitId}/cancel`, {}).expect(200);
      await complete(paymentId);
      expect(await payment(paymentId)).toMatchObject({ status: 'paid', amount: 1100, refundedAmount: 500 });
      expect(await booking(b.id)).toMatchObject({
        appointment: { paymentStatus: 'refunded' },
        labOrder: { paymentStatus: 'paid', total: 600 },
        money: { total: 600, paid: 1100, refunded: 500, due: 0 },
      });
    });

    it('a refund the gateway refuses is kept and can be tried again', async () => {
      const b = await bookedForToday();
      const paymentId = await payOnline(b);
      env.RAZORPAY_KEY_ID = keys.id;
      env.RAZORPAY_KEY_SECRET = keys.secret;
      const { PaymentModel } = await import('../../src/modules/payments/payment.model.js');
      await PaymentModel.updateOne({ _id: paymentId }, { razorpayPaymentId: 'pay_real1' });
      const refund = vi
        .spyOn(razorpay, 'refund')
        .mockRejectedValueOnce(new Error('Razorpay refund failed (502)'));
      // The cancellation itself stands.
      await call(patient, 'post', `/appointments/${b.visitId}/cancel`, {}).expect(200);
      expect(await booking(b.id)).toMatchObject({
        appointment: { status: 'cancelled', paymentStatus: 'paid' },
        money: { refunded: 0, refundPending: 500, refunds: [{ status: 'failed' }] },
      });

      const [p] = (await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data;
      refund.mockResolvedValueOnce({ id: 'rfnd_1', status: 'processed', amount: 50_000 });
      const retry = () => call(admin, 'post', `/payments/${p.id}/refunds/${p.refunds[0].id}/retry`);
      expect((await retry().expect(200)).body.data.refunds[0]).toMatchObject({
        status: 'done',
        gatewayRefundId: 'rfnd_1',
      });
      await retry().expect(400);
      // The same key both times, so the gateway can't pay it twice.
      expect(new Set(refund.mock.calls.map(([, input]) => input.idempotencyKey)).size).toBe(1);
      expect((await booking(b.id)).appointment.paymentStatus).toBe('refunded');
    });

    it('the hospital cancelling a paid part refunds it too', async () => {
      const b = await bookedForToday();
      await payOnline(b);
      await call(admin, 'patch', `/appointments/${b.visitId}/status`, { status: 'cancelled' }).expect(200);
      await labStatus(b.orderId, 'cancelled').expect(200);
      expect((await booking(b.id)).money).toMatchObject({ refunded: 1500, refundPending: 0 });
    });

    it('once the sample is taken a test stays, whoever is faster', async () => {
      const b = await bookedForToday();
      await payOnline(b);
      await atDesk(b.id, 'check-in').expect(200);
      const [cancelled, collected] = await Promise.all([
        call(patient, 'post', `/diagnostics/orders/${b.orderId}/cancel`, {}),
        labStatus(b.orderId, 'sample_collected'),
      ]);
      expect([cancelled.status, collected.status].filter((s) => s === 200)).toHaveLength(1);
      const after = await booking(b.id);
      const wasCancelled = cancelled.status === 200;
      expect(after.labOrder.status).toBe(wasCancelled ? 'cancelled' : 'sample_collected');
      expect(after.money.refunded).toBe(wasCancelled ? 1000 : 0);
    });

    it('a membership discount is shared out, so the refund is what was really paid', async () => {
      const planId = await make('/memberships/plans', {
        name: 'Care',
        price: 1000,
        validityDays: 365,
        benefits: [{ key: 'diagnostics_discount', type: 'percent', value: 10 }],
      });
      await call(admin, 'post', '/memberships', { planId, patientId: patient.id, method: 'cash' }).expect(
        201,
      );
      const b = await bookedForToday();
      const before = await booking(b.id);
      expect(before.labOrder).toMatchObject({ subtotal: 1000, discount: 100, total: 900 });
      await payOnline(b);
      const cancel = await call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${cbc}/cancel`, {});
      expect(cancel.body.data).toMatchObject({ subtotal: 400, discount: 40, total: 360 });
      expect((await booking(b.id)).money).toMatchObject({ total: 860, refunded: 540 });
    });
  });

  it('only the visit moves when it is rescheduled', async () => {
    const b = await bookedForToday();
    await payOnline(b);
    const to = { date: addHospitalDays(today, 2), time: '10:00' };
    await call(patient, 'post', `/appointments/${b.visitId}/reschedule`, to).expect(200);
    expect(await booking(b.id)).toMatchObject({
      appointment: { date: to.date, time: '10:00', paymentStatus: 'paid' },
      labOrder: { date: today, status: 'ordered' },
      money: { refunded: 0 },
    });
    // Today only the lab expects them.
    const arrival = (await atDesk(b.id, 'check-in').expect(200)).body.data;
    expect(arrival).toMatchObject({ visit: { state: 'expected' }, lab: { state: 'waiting' } });
  });

  it('a wrong report taken back reopens the order, and the booking with it', async () => {
    const b = await bookedForToday();
    await call(admin, 'patch', `/appointments/${b.visitId}/status`, { status: 'checked_in' }).expect(200);
    await finishVisit(b.visitId).expect(200);
    const order = (await upload(b.orderId).expect(201)).body.data;
    expect((await booking(b.id)).status).toBe('completed');
    const gone = await call(lab, 'delete', `/diagnostics/orders/${b.orderId}/reports/${order.reports[0].id}`);
    expect(gone.body.data.status).toBe('processing');
    expect((await booking(b.id)).status).toBe('partly_done');
  });

  describe('booked on their own, as before', () => {
    it('a paid visit or order is still cancelled by the hospital only', async () => {
      const visit = (await call(patient, 'post', '/appointments', await visitInput()).expect(201)).body.data;
      const order = (
        await call(patient, 'post', '/diagnostics/orders', {
          branchId,
          testIds: [cbc, sugar],
          date: today,
        }).expect(201)
      ).body.data;
      // Unpaid: one test can go.
      const less = await call(
        patient,
        'post',
        `/diagnostics/orders/${order.id}/tests/${cbc}/cancel`,
        {},
      ).expect(200);
      expect(less.body.data).toMatchObject({ total: 400, paymentStatus: 'unpaid' });
      await complete(await checkout('appointment', visit.id));
      await complete(await checkout('lab_order', order.id));
      await call(patient, 'post', `/appointments/${visit.id}/cancel`, {}).expect(400);
      await call(patient, 'post', `/diagnostics/orders/${order.id}/cancel`, {}).expect(400);
      expect((await mine()).length).toBe(0);
    });

    it('lab tests alone are an arrival of their own', async () => {
      const order = (
        await call(patient, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date: today }).expect(
          201,
        )
      ).body.data;
      // Not paid yet: not expected at the desk, and not checked in there.
      expect(await arrivals(order.orderNo)).toHaveLength(0);
      await atDesk(order.id, 'check-in').expect(400);
      await bookedBeforePrepay({ orderId: order.id });
      const [arrival] = await arrivals(order.orderNo);
      expect(arrival).toMatchObject({ id: order.id, kind: 'lab', due: 600, canCheckIn: true });
      expect(arrival.visit).toBeUndefined();
      await atDesk(order.id, 'payment', { method: 'card' }).expect(200);
      await atDesk(order.id, 'check-in').expect(200);
      // The lab can also work without the desk, as it always could.
      await labStatus(order.id, 'sample_collected').expect(200);
      expect((await arrivals())[0]).toMatchObject({ state: 'done' });

      // One for next week is not on today's list, but is found.
      const later = (
        await call(stranger, 'post', '/diagnostics/orders', {
          branchId,
          testIds: [cbc],
          date: addHospitalDays(today, 5),
        }).expect(201)
      ).body.data;
      await payInApp(app, stranger.token, 'lab_order', later.id);
      expect(await arrivals()).toHaveLength(1);
      expect((await arrivals('someone'))[0]).toMatchObject({
        id: later.id,
        canCheckIn: false,
        lab: { early: true },
      });
    });
  });

  describe('lists, history and refunds by hand', () => {
    it('lists lab orders: the patient their own, the lab every one with filters', async () => {
      const b = await bookedForToday();
      const own = (
        await call(stranger, 'post', '/diagnostics/orders', {
          branchId,
          testIds: [sugar],
          date: today,
        }).expect(201)
      ).body.data;

      const mine = await call(patient, 'get', '/diagnostics/orders/mine').expect(200);
      expect(mine.body.meta).toMatchObject({ page: 1, total: 1 });
      expect(mine.body.data[0]).toMatchObject({
        id: b.orderId,
        status: 'ordered',
        total: 1000,
        branch: expect.objectContaining({ id: branchId }),
      });
      expect(mine.body.data[0].items.map((i: { code: string }) => i.code).sort()).toEqual(['CBC', 'FBS']);
      await call(admin, 'get', '/diagnostics/orders/mine').expect(403);
      await call(patient, 'get', '/diagnostics/orders/mine?page=0').expect(422);

      const all = await call(lab, 'get', '/diagnostics/orders').expect(200);
      expect(all.body.meta.total).toBe(2);
      const byPatient = await call(lab, 'get', `/diagnostics/orders?patientId=${patient.id}`).expect(200);
      expect(byPatient.body.data.map((o: { id: string }) => o.id)).toEqual([b.orderId]);
      const search = await call(lab, 'get', `/diagnostics/orders?search=${own.orderNo}`).expect(200);
      expect(search.body.data.map((o: { id: string }) => o.id)).toEqual([own.id]);
      expect(
        (await call(lab, 'get', `/diagnostics/orders?date=${today}&status=report_ready`).expect(200)).body
          .meta.total,
      ).toBe(0);
      await call(lab, 'get', '/diagnostics/orders?status=nope').expect(422);
      await call(patient, 'get', '/diagnostics/orders').expect(403);
      await call(desk, 'get', '/diagnostics/orders').expect(403);
    });

    it("opens a report from the patient's history for the doctor seeing them", async () => {
      const b = await bookedForToday();
      const report = (await upload(b.orderId).expect(201)).body.data.reports[0] as { id: string };
      await call(admin, 'patch', `/appointments/${b.visitId}/status`, { status: 'checked_in' }).expect(200);

      const path = `/visits/${b.visitId}/history/reports/${b.orderId}/${report.id}/link`;
      const link = await call(doctor, 'get', path).expect(200);
      expect(link.body).toEqual({
        success: true,
        // A signed, short-lived download of the stored file.
        data: {
          url: expect.stringMatching(/\/api\/v1\/files\/reports\/.+\.pdf\?.*sig=/),
          expiresAt: expect.any(String),
        },
      });
      expect(Date.parse(link.body.data.expiresAt)).toBeGreaterThan(Date.now());

      // Only the doctor of this visit, only this patient's orders.
      await call(patient, 'get', path).expect(403);
      // Other staff are not told the visit exists.
      await call(lab, 'get', path).expect(404);
      const theirs = (
        await call(stranger, 'post', '/diagnostics/orders', {
          branchId,
          testIds: [sugar],
          date: today,
        }).expect(201)
      ).body.data;
      await call(doctor, 'get', `/visits/${b.visitId}/history/reports/${theirs.id}/${report.id}/link`).expect(
        404,
      );
      await call(doctor, 'get', `/visits/${b.visitId}/history/reports/nope/${report.id}/link`).expect(422);
    });

    it('marks a refund handed back at the counter as done', async () => {
      const b = await bookedForToday();
      await atDesk(b.id, 'payment', { method: 'cash' }).expect(200);
      await call(patient, 'post', `/diagnostics/orders/${b.orderId}/tests/${sugar}/cancel`, {}).expect(200);
      const [open] = (await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data;
      // Cash goes back by hand: it waits for staff to confirm it.
      expect(open.refunds).toEqual([expect.objectContaining({ amount: 400, status: 'manual' })]);
      const path = `/payments/${open.id}/refunds/${open.refunds[0].id}/complete`;

      await call(lab, 'post', path, {}).expect(403);
      const done = await call(admin, 'post', path, { reference: 'Cash voucher 17' }).expect(200);
      expect(done.body.data).toMatchObject({ id: open.id, refundedAmount: 400 });
      expect(done.body.data.refunds[0]).toMatchObject({
        amount: 400,
        status: 'done',
        reference: 'Cash voucher 17',
      });
      expect((await booking(b.id)).money).toMatchObject({ refunded: 400, refundPending: 0 });
      expect((await call(admin, 'get', '/payments?refunds=open').expect(200)).body.data).toEqual([]);

      await call(admin, 'post', path, {}).expect(409);
      await call(admin, 'post', `/payments/${open.id}/refunds/000000000000000000000000/complete`, {}).expect(
        404,
      );
    });
  });
});
