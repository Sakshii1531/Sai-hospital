import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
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

const saved = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET, mock: env.MOCK_PAYMENTS };
const RELEASED = 'Payment not completed in time';

/**
 * Bookings made in the patient app are paid online first: until then they are held for a few
 * minutes and are not confirmed (not expected at the desk, not paid at the counter). Bookings with
 * nothing to pay are confirmed at once; bookings made before this, and by the hospital, are not
 * affected and are paid at the counter as always.
 */
describe('app bookings are paid online first', () => {
  let admin: Who;
  let patient: Who;
  let other: Who;
  let desk: Who;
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
  const isFree = async (time: string, date = tomorrow) =>
    (
      (await call(patient, 'get', `/appointments/availability?doctorId=${doctorId}&date=${date}`).expect(200))
        .body.data.slots as { time: string; available: boolean }[]
    ).find((s) => s.time === time)!.available;
  const bookVisit = (time: string, who = patient, date = tomorrow) =>
    call(who, 'post', '/appointments', { doctorId, date, time });
  const orderTests = (who = patient, date = tomorrow) =>
    call(who, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date });
  const visit = async (id: string) => (await call(admin, 'get', `/appointments/${id}`).expect(200)).body.data;
  const order = async (id: string, who = patient) =>
    (await call(who, 'get', `/diagnostics/orders/${id}`).expect(200)).body.data;
  const counter = (purpose: string, referenceId: string) =>
    call(admin, 'post', '/payments/counter', { purpose, referenceId, method: 'cash' });
  const payable = async (purpose: string, referenceId: string, who = patient) =>
    (await call(who, 'get', `/payments/payable?purpose=${purpose}&referenceId=${referenceId}`).expect(200))
      .body.data;
  /** Opens the online payment now, to complete it later. */
  const startPaying = async (purpose: string, referenceId: string, who = patient) =>
    (await call(who, 'post', '/payments/checkout', { purpose, referenceId }).expect(201)).body.data
      .paymentId as string;
  const finishPaying = (paymentId: string, who = patient) =>
    call(who, 'post', `/payments/mock/${paymentId}/complete`, { outcome: 'success' }).expect(200);
  const payment = async (id: string, who = patient) =>
    (await call(who, 'get', `/payments/mine/${id}`).expect(200)).body.data;
  const arrivals = async (search: string) =>
    (await call(desk, 'get', `/front-desk/today?search=${encodeURIComponent(search)}`).expect(200)).body.data
      .arrivals as { id: string; due: number }[];
  /** The hold ran out: as if the minutes had passed. */
  const runOut = async (model: 'visit' | 'order', id: string) => {
    const past = { holdExpiresAt: new Date(Date.now() - 1000) };
    if (model === 'visit') await AppointmentModel.updateOne({ _id: id }, past);
    else await LabOrderModel.updateOne({ _id: id }, past);
  };
  /** Moves a visit to today, an hour from now. */
  const toToday = async (id: string) => {
    const startsAt = new Date(Date.now() + 60 * 60_000);
    await AppointmentModel.updateOne(
      { _id: id },
      { date: hospitalToday(startsAt), startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
  };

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
    const deskRole = await make('/roles', { name: 'Receptionist', permissions: ['front_desk.use'] });
    await make('/staff', {
      name: 'Riya Desk',
      email: 'desk@example.com',
      password: 'password123',
      roleId: deskRole,
      branchId,
    });
    desk = await login('desk@example.com');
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

  it('holds a visit booked in the app until it is paid online, and only that confirms it', async () => {
    const before = Date.now();
    const booked = (await bookVisit('10:00').expect(201)).body.data;
    expect(booked).toMatchObject({ status: 'pending_payment', paymentStatus: 'unpaid', fee: 700 });
    const minutes = (Date.parse(booked.holdExpiresAt) - before) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15.1);

    // The time is kept for them meanwhile, and the visit is in their list, to pay for.
    expect(await isFree('10:00')).toBe(false);
    await bookVisit('10:00', other).expect(409);
    const upcoming = (await call(patient, 'get', '/appointments/mine?scope=upcoming').expect(200)).body.data;
    expect(upcoming.map((a: { id: string }) => a.id)).toEqual([booked.id]);
    expect(await payable('appointment', booked.id)).toMatchObject({
      payable: true,
      amount: 700,
      onlineOnly: true,
      holdUntil: booked.holdExpiresAt,
    });

    // Not confirmed: not paid at the counter, not expected at the desk, not checked in there.
    const refused = await counter('appointment', booked.id).expect(400);
    expect(refused.body.error.message).toMatch(/online payment only/);
    await toToday(booked.id);
    expect(await arrivals(booked.bookingNo)).toHaveLength(0);
    await call(desk, 'post', `/front-desk/arrivals/${booked.id}/check-in`).expect(400);
    // Nor can it be moved before it is paid.
    const move = await call(patient, 'post', `/appointments/${booked.id}/reschedule`, {
      date: addHospitalDays(tomorrow, 1),
      time: '11:00',
    });
    expect(move.status).toBe(400);
    expect(move.body.error.message).toMatch(/Pay for this booking first/);

    await payInApp(app, patient.token, 'appointment', booked.id);
    const confirmed = await visit(booked.id);
    expect(confirmed).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(confirmed.holdExpiresAt).toBeUndefined();
    expect((await arrivals(booked.bookingNo))[0]).toMatchObject({ id: booked.id, due: 0 });
    await call(desk, 'post', `/front-desk/arrivals/${booked.id}/check-in`).expect(200);
  });

  it('lets an unpaid visit go when its minutes run out; a late payment confirms it, or is refunded', async () => {
    const first = (await bookVisit('10:00').expect(201)).body.data;
    const paying = await startPaying('appointment', first.id);
    await runOut('visit', first.id);
    expect(await appointmentService.sweep()).toMatchObject({ released: 1 });
    expect(await visit(first.id)).toMatchObject({ status: 'cancelled', cancelReason: RELEASED });
    expect(await isFree('10:00')).toBe(true);
    expect((await payable('appointment', first.id)).payable).toBe(false);
    expect(await appointmentService.sweep()).toMatchObject({ released: 0 }); // once only

    // The money came in after all, and the time is still free: booked after all.
    await finishPaying(paying);
    expect(await visit(first.id)).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(await isFree('10:00')).toBe(false);

    // This time someone else took the time meanwhile: the payment is given back.
    const second = (await bookVisit('11:00').expect(201)).body.data;
    const late = await startPaying('appointment', second.id);
    await runOut('visit', second.id);
    // Read before the sweep comes round: let go all the same.
    expect((await call(patient, 'get', `/appointments/${second.id}`).expect(200)).body.data.status).toBe(
      'cancelled',
    );
    await bookVisit('11:00', other).expect(201);
    await finishPaying(late);
    expect((await visit(second.id)).status).toBe('cancelled');
    const refunded = await payment(late);
    expect(refunded.refundedAmount ?? refunded.refunds?.[0]?.amount).toBe(700);
    // Never booked twice; the hospital is told, to call the patient.
    const alert = await InboxModel.findOne({ event: 'staff.late_payment_refunded' }).lean().exec();
    expect(alert?.body).toMatch(/₹700 is being refunded/);
  });

  it('holds lab tests booked in the app until they are paid, and lets them go when not', async () => {
    const tests = (await orderTests().expect(201)).body.data;
    expect(tests).toMatchObject({ status: 'pending_payment', paymentStatus: 'unpaid', total: 600 });
    expect(tests.holdExpiresAt).toEqual(expect.any(String));
    expect((await counter('lab_order', tests.id).expect(400)).body.error.message).toMatch(
      /online payment only/,
    );

    await payInApp(app, patient.token, 'lab_order', tests.id);
    const paid = await order(tests.id);
    expect(paid).toMatchObject({ status: 'ordered', paymentStatus: 'paid' });
    expect(paid.holdExpiresAt).toBeUndefined();

    // Not paid in time: cancelled, but a payment that arrives late still confirms them.
    const unpaid = (await orderTests().expect(201)).body.data;
    const paying = await startPaying('lab_order', unpaid.id);
    await runOut('order', unpaid.id);
    expect(await order(unpaid.id)).toMatchObject({ status: 'cancelled', cancelReason: RELEASED });
    await finishPaying(paying);
    expect(await order(unpaid.id)).toMatchObject({ status: 'ordered', paymentStatus: 'paid' });

    // Cancelled by the patient before paying: nothing to refund.
    const changedMind = (await orderTests().expect(201)).body.data;
    await call(patient, 'post', `/diagnostics/orders/${changedMind.id}/cancel`, {}).expect(200);
    expect(await order(changedMind.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
  });

  it('keeps bookings made before this, and by the hospital, to be paid at the counter as always', async () => {
    // Made in the app before payment came first: confirmed and unpaid.
    const old = (await bookVisit('10:00').expect(201)).body.data;
    const oldTests = (await orderTests(patient, hospitalToday()).expect(201)).body.data;
    await AppointmentModel.updateOne({ _id: old.id }, { status: 'booked', $unset: { holdExpiresAt: 1 } });
    await LabOrderModel.updateOne({ _id: oldTests.id }, { status: 'ordered', $unset: { holdExpiresAt: 1 } });
    await toToday(old.id);
    expect(await appointmentService.sweep()).toMatchObject({ released: 0 }); // never let go
    expect(
      (await call(patient, 'get', '/appointments/mine?scope=upcoming').expect(200)).body.data,
    ).toHaveLength(1);

    // At the desk: expected, paid at the counter and checked in.
    expect((await arrivals(old.bookingNo))[0]).toMatchObject({ id: old.id, due: 700 });
    await call(desk, 'post', `/front-desk/arrivals/${old.id}/payment`, { method: 'upi' }).expect(200);
    await call(desk, 'post', `/front-desk/arrivals/${old.id}/check-in`).expect(200);
    await counter('lab_order', oldTests.id).expect(201);
    await call(desk, 'post', `/front-desk/arrivals/${oldTests.id}/check-in`).expect(200);

    // Or paid online by the patient, if they like.
    const another = (await bookVisit('12:00').expect(201)).body.data;
    await AppointmentModel.updateOne({ _id: another.id }, { status: 'booked', $unset: { holdExpiresAt: 1 } });
    expect(await payable('appointment', another.id)).toMatchObject({ payable: true });
    await payInApp(app, patient.token, 'appointment', another.id);
    expect(await visit(another.id)).toMatchObject({ status: 'booked', paymentStatus: 'paid' });

    // Booked by the hospital for a patient (a phone call): confirmed, paid when they come.
    const byPhone = (
      await call(admin, 'post', '/appointments', {
        patientId: other.id,
        doctorId,
        date: tomorrow,
        time: '13:00',
      }).expect(201)
    ).body.data;
    expect(byPhone).toMatchObject({ status: 'booked', paymentStatus: 'unpaid', bookedBy: 'admin' });
    await counter('appointment', byPhone.id).expect(201);
  });

  it('refuses app bookings with something to pay when online payment is off; the hospital still books', async () => {
    env.MOCK_PAYMENTS = false; // no Razorpay keys and no test gateway
    expect((await call(patient, 'get', '/payments/config').expect(200)).body.data.onlineEnabled).toBe(false);
    const refused = await bookVisit('10:00').expect(400);
    expect(refused.body.error.message).toMatch(/Online payment is not available/);
    await orderTests().expect(400);
    expect(await AppointmentModel.countDocuments()).toBe(0);
    expect(await isFree('10:00')).toBe(true);

    await call(admin, 'post', '/appointments', {
      patientId: patient.id,
      doctorId,
      date: tomorrow,
      time: '10:00',
    }).expect(201);
  });

  it('lists the patient\'s upcoming visits with the latest booked first', async () => {
    const later = (await bookVisit('11:00').expect(201)).body.data.id as string;
    await new Promise((r) => setTimeout(r, 5)); // booked a moment after
    const sooner = (await bookVisit('10:00').expect(201)).body.data.id as string;
    const upcoming = (await call(patient, 'get', '/appointments/mine?scope=upcoming').expect(200)).body.data;
    expect(upcoming.map((a: { id: string }) => a.id)).toEqual([sooner, later]);
    // The hospital's list too.
    const all = (await call(admin, 'get', '/appointments').expect(200)).body.data;
    expect(all.map((a: { id: string }) => a.id)).toEqual([sooner, later]);
  });

  it('does not book in the app a time starting too soon to pay for it; the hospital still can', async () => {
    // A doctor with a slot every 5 minutes, so one starts 5 to 10 minutes from now.
    const quick = await make('/doctors', {
      name: 'Dr. Meera Iyer',
      branchId,
      departmentId: (await make('/departments', { name: 'Paediatrics' })) as string,
      qualification: 'MBBS',
      experienceYears: 5,
      consultationFee: 700,
      slotMinutes: 5,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:59' })),
    });
    const FIVE = 5 * 60_000;
    let startsAt = new Date(Math.ceil(Date.now() / FIVE) * FIVE + FIVE);
    // 23:55 is no slot (it would end after 23:59): the next is 00:05, still within the notice.
    const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16);
    if (ist(startsAt) === '23:55') startsAt = new Date(startsAt.getTime() + 2 * FIVE);
    const soon = { doctorId: quick, date: hospitalToday(startsAt), time: ist(startsAt) };

    const refused = await call(patient, 'post', '/appointments', soon).expect(400);
    expect(refused.body.error.message).toBe(
      "Bookings in the app need at least 15 minutes' notice. Please pick a later time.",
    );
    // The app lists it as taken, given the same notice.
    const day = (
      await call(
        patient,
        'get',
        `/appointments/availability?doctorId=${quick}&date=${soon.date}&noticeMinutes=15`,
      ).expect(200)
    ).body.data.slots as { time: string; available: boolean }[];
    expect(day.find((s) => s.time === soon.time)?.available).toBe(false);
    // The front desk books it for someone standing there.
    await call(admin, 'post', '/appointments', { ...soon, patientId: patient.id }).expect(201);
  });

  it('gives a doctor visit and lab tests paid together one deadline, and lets both go together', async () => {
    const booked = (await bookVisit('10:00').expect(201)).body.data;
    const tests = (await orderTests().expect(201)).body.data;
    // The visit's wait is the shorter one (its slot starts soon, say).
    const soon = new Date(Date.now() + 1500);
    await AppointmentModel.updateOne({ _id: booked.id }, { holdExpiresAt: soon });

    const billId = (
      await call(patient, 'post', '/payments/bills', {
        items: [
          { purpose: 'appointment', referenceId: booked.id },
          { purpose: 'lab_order', referenceId: tests.id },
        ],
      }).expect(201)
    ).body.data.id as string;
    // The tests now wait only as long as the visit.
    const lab = await LabOrderModel.findById(tests.id).lean().exec();
    expect(lab?.holdExpiresAt?.getTime()).toBe(soon.getTime());
    expect(await payable('combined', billId)).toMatchObject({ payable: true, holdUntil: soon.toISOString() });

    await new Promise((r) => setTimeout(r, 1700));
    // Both let go: the bill says so, and offers neither part on its own.
    const after = await payable('combined', billId);
    expect(after).toMatchObject({ payable: false, released: true });
    expect(after.reason).toBe(
      'The time you picked was released because the payment was not completed in time. Please book again.',
    );
    expect(after.parts.map((p: { payable: boolean }) => p.payable)).toEqual([false, false]);
    expect(after.holdUntil).toBeUndefined();
    expect(await appointmentService.sweep()).toMatchObject({ released: 1 });
    expect(await order(tests.id)).toMatchObject({ status: 'cancelled', cancelReason: RELEASED });
  });
});
