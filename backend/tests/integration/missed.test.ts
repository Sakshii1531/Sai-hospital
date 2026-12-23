import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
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

const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };
const GRACE = 15;

/**
 * A hospital visit nobody checks in for: kept during the grace minutes, then missed (its slot let
 * go, nobody else moved), usable until its last valid day for a new time or a walk-in, then expired.
 */
describe('missed appointments', () => {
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

  const slots = async (date: string) =>
    (await call(patient, 'get', `/appointments/availability?doctorId=${doctorId}&date=${date}`).expect(200))
      .body.data.slots as { time: string; startsAt: string; available: boolean }[];
  const freeTime = async (date: string) => (await slots(date)).find((s) => s.available)!.time;

  /** Books a visit in the app (tomorrow) and pays, then moves it to start `minutes` from now (negative: in the past). */
  const visitAt = async (minutes: number, who = patient) => {
    const date = addHospitalDays(hospitalToday(), 1);
    const booked = (
      await call(who, 'post', '/appointments', { doctorId, date, time: await freeTime(date) }).expect(201)
    ).body.data;
    await payInApp(app, who.token, 'appointment', booked.id);
    const startsAt = new Date(Date.now() + minutes * 60_000);
    await AppointmentModel.updateOne(
      { _id: booked.id },
      { date: hospitalToday(startsAt), startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
    return {
      id: booked.id as string,
      bookingNo: booked.bookingNo as string,
      token: booked.token as number,
      startsAt,
    };
  };
  /** Books a visit and moves it to 09:00 hospital time, `daysAgo` days back. */
  const visitDaysAgo = async (daysAgo: number) => {
    const v = await visitAt(120);
    const date = addHospitalDays(hospitalToday(), -daysAgo);
    const startsAt = new Date(`${date}T09:00:00+05:30`);
    await AppointmentModel.updateOne(
      { _id: v.id },
      { date, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
    return { ...v, date, startsAt };
  };
  const get = async (id: string, who = patient) =>
    (await call(who, 'get', `/appointments/${id}`).expect(200)).body.data;
  const queue = async (id: string, who = patient) =>
    (await call(who, 'get', `/appointments/${id}/queue`).expect(200)).body.data;
  const stored = (id: string) => AppointmentModel.findById(id).lean();
  const validFor = (days: number) =>
    call(admin, 'patch', '/settings', { appointmentValidityDays: days }).expect(200);
  const arrival = async (search: string) =>
    (await call(desk, 'get', `/front-desk/today?search=${encodeURIComponent(search)}`).expect(200)).body.data
      .arrivals[0];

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
    env.RAZORPAY_KEY_ID = keys.id;
    env.RAZORPAY_KEY_SECRET = keys.secret;
  });

  it('keeps the slot during the grace minutes, without an estimate that slides along with the clock', async () => {
    const late = await visitAt(-7); // 5:30 slot, 5:37 now
    expect(await get(late.id)).toMatchObject({ status: 'booked' });
    const status = await queue(late.id);
    expect(status).toMatchObject({ phase: 'waiting', checkedIn: false, expectedAt: null });
    expect(status.checkInBy).toBe(new Date(late.startsAt.getTime() + GRACE * 60_000).toISOString());

    // Checking in within the grace minutes keeps the booked time and token: nothing moves.
    await call(desk, 'post', `/front-desk/arrivals/${late.id}/check-in`).expect(200);
    const checkedIn = await get(late.id);
    expect(checkedIn).toMatchObject({
      status: 'checked_in',
      token: late.token,
      startsAt: late.startsAt.toISOString(),
    });
    expect(checkedIn.missedSlotAt).toBeUndefined();
    expect(await queue(late.id)).toMatchObject({ checkedIn: true, checkInBy: null });
  });

  it('marks it missed after the grace minutes and lets the slot go, without moving anybody else', async () => {
    await validFor(2);
    const gone = await visitAt(-(GRACE + 5));
    const next = await visitAt(10, other);
    const nextBefore = await stored(next.id);

    const missed = await get(gone.id);
    expect(missed).toMatchObject({
      status: 'missed',
      validUntil: addHospitalDays(hospitalToday(gone.startsAt), 2),
      checkInUntil: addHospitalDays(hospitalToday(gone.startsAt), 2),
      canReschedule: true,
      startsAt: gone.startsAt.toISOString(),
    });
    expect(missed.missedAt).toBeDefined();
    expect(await stored(gone.id)).toMatchObject({ holdsSlot: false });
    expect(await queue(gone.id)).toMatchObject({ phase: 'missed', expectedAt: null });

    // The next patient keeps their time, token and place: the missed one isn't ahead of them.
    const after = await stored(next.id);
    expect(after).toMatchObject({
      startsAt: nextBefore!.startsAt,
      token: nextBefore!.token,
      status: 'booked',
    });
    expect(await queue(next.id, other)).toMatchObject({ ahead: 0, expectedAt: next.startsAt.toISOString() });

    // Nothing is held for the missed patient on the next days: every slot stays open to all.
    for (const days of [1, 2]) {
      const day = await slots(addHospitalDays(hospitalToday(), days));
      expect(day.filter((s) => new Date(s.startsAt) > new Date()).every((s) => s.available)).toBe(true);
    }
    expect(await AppointmentModel.countDocuments({ patientId: patient.id, holdsSlot: true })).toBe(0);

    // The doctor's board counts it as "did not come", and it can't be called in.
    const board = (
      await call(
        admin,
        'get',
        `/appointments/queue?doctorId=${doctorId}&date=${hospitalToday(gone.startsAt)}`,
      ).expect(200)
    ).body.data;
    expect(board.summary.noShow).toBe(1);
    expect(
      (await call(admin, 'post', `/appointments/${gone.id}/call`).expect(400)).body.error.message,
    ).toMatch(/check them in first/);
  });

  it('lets the patient pick another free time within the validity days, at no charge', async () => {
    await validFor(2);
    const v = await visitAt(-(GRACE + 30)); // paid online when booked
    const missed = await get(v.id);
    expect(missed).toMatchObject({ status: 'missed', paymentStatus: 'paid', fee: 700 });
    const lastDay = missed.validUntil as string;

    // Listed as upcoming, missed; a paid missed visit can't be cancelled by the patient.
    const upcoming = (await call(patient, 'get', '/appointments/mine?scope=upcoming').expect(200)).body.data;
    expect(upcoming.map((a: { id: string; status: string }) => [a.id, a.status])).toEqual([[v.id, 'missed']]);
    await call(patient, 'post', `/appointments/${v.id}/cancel`).expect(400);

    // Only up to the last valid day, and only their own.
    const tooLate = addHospitalDays(lastDay, 1);
    expect(
      (
        await call(patient, 'post', `/appointments/${v.id}/reschedule`, {
          date: tooLate,
          time: await freeTime(tooLate),
        }).expect(400)
      ).body.error.message,
    ).toMatch(/valid until/);
    const date = addHospitalDays(hospitalToday(), 1);
    const time = await freeTime(date);
    await call(other, 'post', `/appointments/${v.id}/reschedule`, { date, time }).expect(404);

    const moved = (
      await call(patient, 'post', `/appointments/${v.id}/reschedule`, { date, time }).expect(200)
    ).body.data;
    expect(moved).toMatchObject({
      status: 'booked',
      date,
      time,
      fee: 700,
      paymentStatus: 'paid',
      rescheduleCount: 0, // a missed visit's new time doesn't count toward the limit
      validUntil: lastDay, // and missing it again doesn't stretch the booking
      originalStartsAt: v.startsAt.toISOString(),
    });
    expect(moved.missedAt).toBeUndefined();
    expect(await stored(v.id)).toMatchObject({ holdsSlot: true });
    // The new slot is taken for everyone else.
    expect((await slots(date)).find((s) => s.time === time)!.available).toBe(false);
    // Nothing more to pay.
    await call(patient, 'post', '/payments/checkout', { purpose: 'appointment', referenceId: v.id }).expect(
      400,
    );

    // Missed again: the same last day, not a new one.
    const again = new Date(Date.now() - (GRACE + 1) * 60_000);
    await AppointmentModel.updateOne({ _id: v.id }, { date: hospitalToday(again), startsAt: again });
    expect(await get(v.id)).toMatchObject({ status: 'missed', validUntil: lastDay });
  });

  it('lets the reception check a missed patient into that day’s walk-in queue, until the booking expires', async () => {
    await validFor(2);
    const yesterday = await visitDaysAgo(1);
    const lapsed = await visitDaysAgo(3);

    const at = await arrival(yesterday.bookingNo);
    expect(at.visit).toMatchObject({
      state: 'missed',
      canCheckIn: true,
      validUntil: addHospitalDays(yesterday.date, 2),
    });
    expect(at).toMatchObject({ state: 'missed', canCheckIn: true, due: 0 });

    const checkedIn = (await call(desk, 'post', `/front-desk/arrivals/${yesterday.id}/check-in`).expect(200))
      .body.data;
    expect(checkedIn.visit).toMatchObject({ state: 'waiting', date: hospitalToday() });
    const visit = await get(yesterday.id);
    expect(visit).toMatchObject({ status: 'checked_in', date: hospitalToday(), token: 1 });
    expect(Date.now() - Date.parse(visit.startsAt)).toBeLessThan(60_000);
    expect(visit.missedSlotAt).toBe(yesterday.startsAt.toISOString());
    const board = (await call(admin, 'get', `/appointments/queue?doctorId=${doctorId}`).expect(200)).body
      .data;
    expect(board).toMatchObject({ nextId: yesterday.id, summary: { arrived: 1 } });

    // Three days ago, valid for two: expired, at the desk and for the patient.
    const old = await arrival(lapsed.bookingNo);
    expect(old.visit).toMatchObject({ state: 'expired', canCheckIn: false });
    expect(old.visit.validUntil).toBeUndefined();
    expect(old).toMatchObject({ state: 'expired', canCheckIn: false, due: 0 });
    expect(
      (await call(desk, 'post', `/front-desk/arrivals/${lapsed.id}/check-in`).expect(400)).body.error.message,
    ).toMatch(/expired/);
    expect(await get(lapsed.id)).toMatchObject({ status: 'expired', canReschedule: false });
    const date = addHospitalDays(hospitalToday(), 1);
    expect(
      (
        await call(patient, 'post', `/appointments/${lapsed.id}/reschedule`, {
          date,
          time: await freeTime(date),
        }).expect(400)
      ).body.error.message,
    ).toMatch(/expired/);
    const closed = (await call(patient, 'get', '/appointments/mine?scope=cancelled').expect(200)).body.data;
    expect(closed.map((a: { id: string }) => a.id)).toEqual([lapsed.id]);
  });

  it('runs in the worker once, video consultations left alone', async () => {
    await validFor(1);
    const a = await visitAt(-(GRACE + 1));
    const b = await visitAt(-(GRACE + 30), other);
    const notYet = await visitAt(-(GRACE - 2));
    const video = await visitAt(-120);
    await AppointmentModel.updateOne({ _id: video.id }, { mode: 'video' });

    expect(await appointmentService.sweep()).toMatchObject({ released: 0, missed: 2, expired: 0 });
    expect(await appointmentService.sweep()).toMatchObject({ released: 0, missed: 0, expired: 0 });
    expect(await stored(notYet.id)).toMatchObject({ status: 'booked', holdsSlot: true });
    expect(await stored(video.id)).toMatchObject({ status: 'booked' });

    // Two days on: past the last valid day.
    const later = new Date(Date.now() + 2 * 86_400_000);
    expect(await appointmentService.sweep(later)).toMatchObject({ released: 0, missed: 1, expired: 3 });
    for (const id of [a.id, b.id, notYet.id]) expect(await stored(id)).toMatchObject({ status: 'expired' });
  });

  it('a visit booked with lab tests: missed alone, the booking stays open and the visit can get a new time', async () => {
    await validFor(2);
    const date = addHospitalDays(hospitalToday(), 1);
    const created = (
      await call(patient, 'post', '/bookings', {
        appointment: { doctorId, date, time: await freeTime(date) },
        lab: { testIds: [cbc], date: hospitalToday() },
      }).expect(201)
    ).body.data;
    const visitId = created.appointment.id as string;
    await payBillInApp(app, patient.token, [
      { purpose: 'appointment', referenceId: visitId },
      { purpose: 'lab_order', referenceId: created.labOrder.id },
    ]);
    const startsAt = new Date(Date.now() - (GRACE + 10) * 60_000);
    await AppointmentModel.updateOne({ _id: visitId }, { date: hospitalToday(startsAt), startsAt });

    const booking = (await call(patient, 'get', `/bookings/${created.id}`).expect(200)).body.data;
    expect(booking.appointment).toMatchObject({ status: 'missed', canReschedule: true });
    expect(booking.labOrder).toMatchObject({ status: 'ordered' });
    expect(booking.status).not.toBe('cancelled');
    expect(booking.cancel.appointment).toMatchObject({
      allowed: false,
      reason: expect.stringMatching(/missed/),
    });
    expect(booking.cancel.labOrder).toMatchObject({ allowed: true });
    const open = (await call(patient, 'get', '/bookings/mine?scope=open').expect(200)).body.data;
    expect(open.map((b: { id: string }) => b.id)).toEqual([created.id]);

    // The lab part goes on by itself at the reception.
    const desk1 = await arrival(created.bookingNo);
    expect(desk1.visit).toMatchObject({ state: 'missed', canCheckIn: true });
    await call(desk, 'post', `/front-desk/arrivals/${created.id}/check-in`, { parts: ['lab'] }).expect(200);
    expect((await arrival(created.bookingNo)).visit.state).toBe('missed');

    // A new time for the visit only.
    const time = await freeTime(date);
    await call(patient, 'post', `/appointments/${visitId}/reschedule`, { date, time }).expect(200);
    const after = (await call(patient, 'get', `/bookings/${created.id}`).expect(200)).body.data;
    expect(after.appointment).toMatchObject({ status: 'booked', date, time });
    expect(after.labOrder.combinedBookingId).toBe(created.id);
  });
});
