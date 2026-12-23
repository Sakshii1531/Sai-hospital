import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { HomeVisitModel } from '../../src/modules/home-visits/home-visit.model.js';
import { homeVisitService } from '../../src/modules/home-visits/index.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { LeadModel } from '../../src/modules/leads/lead.model.js';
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
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

const MIN = 60_000;
const prescription = {
  diagnosis: 'Viral fever',
  medicines: [{ name: 'Paracetamol 650', dosage: '1 tablet', frequency: 'Twice a day', duration: '3 days' }],
  followUpDate: addHospitalDays(hospitalToday(), 7),
};
const address = {
  label: 'Home',
  houseNo: 'Flat 4B',
  street: 'Lane 5, Koregaon Park',
  locality: 'Koregaon Park',
  city: 'Pune',
  pincode: '411001',
};

/**
 * A doctor's home visit: a third way to see a doctor, beside the clinic and video. Its own hours
 * (never the clinic's), its own dispatch status and queue, prepaid online; the prescription, the
 * invoice and the follow-up are the clinic visit's own. Fees are fair: one at most, never on the
 * hospital's side.
 */
describe('doctor home visits', () => {
  let admin: Who;
  let patient: Who;
  let doctor: Who;
  let desk: Who;
  let branchId: string;
  let otherBranchId: string;
  let doctorId: string;
  let clinicOnlyId: string;
  let departmentId: string;
  const tomorrow = addHospitalDays(hospitalToday(), 1);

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
  const book = (time = '14:00', extra: object = {}, date = tomorrow) =>
    call(patient, 'post', '/home-visits', {
      doctorId,
      date,
      time,
      address,
      contactPhone: '9876543210',
      symptoms: 'Fever and weakness for 3 days, unable to travel',
      ...extra,
    });
  const bookPaid = async (time = '14:00') => {
    const visit = (await book(time).expect(201)).body.data;
    await payInApp(app, patient.token, 'home_visit', visit.id);
    return visit.id as string;
  };
  const get = async (id: string, who = patient) =>
    (await call(who, 'get', `/home-visits/${id}`).expect(200)).body.data;
  const refunds = async (id: string) => {
    const payments = (await call(patient, 'get', `/payments/mine?referenceId=${id}`).expect(200)).body
      .data as {
      refunds?: { amount: number; status: string }[];
    }[];
    return payments.flatMap((p) => p.refunds ?? []).reduce((sum, r) => sum + r.amount, 0);
  };
  /** Moves a visit (and its appointment) to today, `minutes` from now. */
  const toToday = async (id: string, minutes = 60) => {
    const v = await HomeVisitModel.findById(id).lean().exec();
    const startsAt = new Date(Date.now() + minutes * MIN);
    const date = hospitalToday(startsAt);
    await HomeVisitModel.updateOne({ _id: id }, { date, startsAt });
    await AppointmentModel.updateOne(
      { _id: v!.appointmentId },
      { date, startsAt, endsAt: new Date(startsAt.getTime() + 30 * MIN) },
    );
  };
  const confirmAndGo = async (id: string) => {
    await call(admin, 'post', `/home-visits/${id}/confirm`, { routeNote: 'Via North Main Road' }).expect(200);
    await toToday(id);
    await call(doctor, 'post', `/home-visits/${id}/on-the-way`).expect(200);
  };

  beforeEach(async () => {
    env.RAZORPAY_KEY_ID = undefined; // the built-in test gateway
    env.RAZORPAY_KEY_SECRET = undefined;
    await UserModel.create({
      name: 'Root Admin',
      email: 'root@example.com',
      role: 'admin',
      passwordHash: await hashPassword('password123'),
    });
    admin = await login('root@example.com');
    const mobile = newMobile();
    await UserModel.create({
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: 'patient',
      mobile,
      phone: mobile,
      dateOfBirth: '1960-05-01',
      gender: 'female',
    });
    patient = await login('asha@example.com');

    const branch = (name: string, code: string, latitude: number, longitude: number) =>
      make('/branches', {
        name,
        code,
        address: '12 MG Road',
        city: 'Pune',
        phone: '+91 20 1234 5678',
        latitude,
        longitude,
      });
    branchId = await branch('Main', 'MAIN', 18.52, 73.85);
    otherBranchId = await branch('Hadapsar', 'HDP', 18.5, 73.93);
    departmentId = await make('/departments', { name: 'General Medicine' });
    const doctorRole = await make('/roles', { name: 'Doctor', permissions: ['teleconsult.conduct'] });
    const userId = await make('/staff', {
      name: 'Dr. Meera Iyer',
      email: 'meera@example.com',
      password: 'password123',
      roleId: doctorRole,
    });
    const deskRole = await make('/roles', { name: 'Receptionist', permissions: ['front_desk.use'] });
    await make('/staff', {
      name: 'Desk',
      email: 'desk@example.com',
      password: 'password123',
      roleId: deskRole,
      branchId,
    });
    doctor = await login('meera@example.com');
    desk = await login('desk@example.com');
    const everyDay = (start: string, end: string) =>
      [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start, end }));
    const base = { branchId, departmentId, qualification: 'MBBS, MD', experienceYears: 10, slotMinutes: 20 };
    doctorId = await make('/doctors', {
      ...base,
      name: 'Dr. Meera Iyer',
      consultationFee: 800,
      schedule: everyDay('09:00', '12:00'),
      offersHomeVisit: true,
      // Right after the clinic: the first home time is too close to it (travel), so it is never offered.
      homeVisitSchedule: everyDay('12:00', '17:00'),
      userId,
    });
    clinicOnlyId = await make('/doctors', {
      ...base,
      name: 'Dr. Ravi Shah',
      consultationFee: 600,
      schedule: everyDay('09:00', '12:00'),
    });
    await call(admin, 'patch', '/home-visits/settings', {
      defaultFee: 500,
      areas: [
        { pincode: '411001', area: 'Koregaon Park', branchId },
        { pincode: '411028', area: 'Hadapsar', branchId: otherBranchId, fee: 350 },
      ],
      radii: [{ branchId, km: 5 }],
      visitMinutes: 30,
      travelBufferMinutes: 30,
      minNoticeHours: 3,
      freeCancellationHours: 6,
      lateCancellationFee: 200,
      missedVisitFee: 300,
      validityDays: 2,
    }).expect(200);
  });

  it('is offered only by doctors enabled for house calls, in hours apart from the clinic', async () => {
    const offering = (await call(patient, 'get', '/doctors?offersHomeVisit=true&isActive=true').expect(200))
      .body.data;
    expect(offering.map((d: { id: string }) => d.id)).toEqual([doctorId]);

    // Home-visit hours can never overlap the clinic (OPD) hours.
    await call(admin, 'post', '/doctors', {
      name: 'Dr. Overlap',
      branchId,
      departmentId,
      qualification: 'MBBS',
      experienceYears: 3,
      consultationFee: 500,
      schedule: [{ day: 1, start: '09:00', end: '12:00' }],
      offersHomeVisit: true,
      homeVisitSchedule: [{ day: 1, start: '11:00', end: '14:00' }],
    }).expect(422);
    await call(admin, 'patch', `/doctors/${doctorId}`, {
      homeVisitSchedule: [{ day: 1, start: '10:00', end: '13:00' }],
    }).expect(400);

    await book('14:00', { doctorId: clinicOnlyId }).expect(400);

    // Times come from the home-visit hours, one per visit + travel; 12:00 is too close to the clinic.
    const times = (
      await call(patient, 'get', `/home-visits/availability?doctorId=${doctorId}&date=${tomorrow}`).expect(
        200,
      )
    ).body.data.slots as { time: string; available: boolean }[];
    expect(times.map((s) => [s.time, s.available])).toEqual([
      ['12:00', false],
      ['13:00', true],
      ['14:00', true],
      ['15:00', true],
      ['16:00', true],
    ]);
    // The clinic's own slots are untouched.
    const clinic = (
      await call(patient, 'get', `/appointments/availability?doctorId=${doctorId}&date=${tomorrow}`).expect(
        200,
      )
    ).body.data.slots as { time: string }[];
    expect(clinic.map((s) => s.time)).toEqual([
      '09:00',
      '09:20',
      '09:40',
      '10:00',
      '10:20',
      '10:40',
      '11:00',
      '11:20',
      '11:40',
    ]);
  });

  it('checks the address: this branch, the other branch, or a hospital/video visit instead', async () => {
    const check = async (query: string) =>
      (await call(patient, 'get', `/home-visits/serviceability?${query}`).expect(200)).body.data;

    expect(await check(`pincode=411001&doctorId=${doctorId}`)).toMatchObject({
      serviceable: true,
      doctorCovers: true,
    });
    // Hadapsar is served, but by the other branch: the patient is told so.
    const other = await check(`pincode=411028&doctorId=${doctorId}`);
    expect(other).toMatchObject({
      serviceable: false,
      doctorCovers: false,
      branches: [{ id: otherBranchId, name: 'Hadapsar' }],
    });
    expect(other.message).toContain('Hadapsar');
    // Nobody serves it: book a hospital visit or a video consultation instead.
    expect(await check('pincode=560001')).toMatchObject({
      serviceable: false,
      branches: [],
      alternatives: ['hospital_visit', 'video_consultation'],
    });
    // Not a listed PIN code, but within 5 km of the Main branch.
    expect(await check('pincode=411045&latitude=18.53&longitude=73.86')).toMatchObject({
      serviceable: true,
      branches: [{ id: branchId, by: 'radius' }],
    });

    await book('14:00', { address: { ...address, pincode: '411028' } }).expect(400);
    await book('14:00', { address: { ...address, pincode: '560001' } }).expect(400);
  });

  it("shows doctors of every branch serving the address, and books under the doctor's branch", async () => {
    // 411001 is served by both branches now: no branch to pick, the address decides.
    await call(admin, 'patch', '/home-visits/settings', {
      areas: [
        { pincode: '411001', area: 'Koregaon Park', branchId },
        { pincode: '411001', area: 'Koregaon Park', branchId: otherBranchId, fee: 350 },
      ],
    }).expect(200);
    await call(admin, 'patch', '/home-visits/settings', {
      areas: [
        { pincode: '411001', area: 'A', branchId },
        { pincode: '411001', area: 'B', branchId },
      ],
    }).expect(422);
    const covered = (await call(patient, 'get', '/home-visits/serviceability?pincode=411001').expect(200))
      .body.data;
    expect(covered.branches.map((b: { id: string }) => b.id).sort()).toEqual(
      [branchId, otherBranchId].sort(),
    );

    const eastDoctor = await make('/doctors', {
      name: 'Dr. Kavita Desai',
      branchId: otherBranchId,
      departmentId,
      qualification: 'MBBS',
      experienceYears: 8,
      consultationFee: 700,
      slotMinutes: 20,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
      offersHomeVisit: true,
      homeVisitSchedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '13:00', end: '17:00' })),
    });
    const visit = (await book('14:00', { doctorId: eastDoctor }).expect(201)).body.data;
    // Tagged with the doctor's branch (dispatch, routing, reports), with that branch's area fee.
    expect(visit).toMatchObject({
      branch: { id: otherBranchId },
      pricing: { homeVisitFee: 350, feeSource: 'area' },
    });
    const payable = (
      await call(patient, 'get', `/payments/payable?purpose=home_visit&referenceId=${visit.id}`).expect(200)
    ).body.data;
    expect(payable.amount).toBe(1050);
  });

  it('is prepaid online, with the home-visit fee, and gives the patient a 4-digit code', async () => {
    const quote = (
      await call(
        patient,
        'get',
        `/home-visits/quote?doctorId=${doctorId}&date=${tomorrow}&pincode=411001`,
      ).expect(200)
    ).body.data;
    expect(quote).toMatchObject({
      consultationFee: 800,
      homeVisitFee: 500,
      feeSource: 'default',
      total: 1300,
      policy: { lateCancellationFee: 200, missedVisitFee: 300, validityDays: 2 },
    });
    // A doctor's own fee comes first.
    await call(admin, 'patch', `/doctors/${doctorId}`, { homeVisitFee: 650 }).expect(200);

    const held = (await book().expect(201)).body.data;
    expect(held).toMatchObject({
      status: 'pending_payment',
      pricing: { homeVisitFee: 650, feeSource: 'doctor', total: 1450 },
    });
    expect(held.verificationCode).toBeUndefined();
    // The time is held for it meanwhile; it can't be paid at the counter.
    await book('14:00').expect(409);
    await call(admin, 'post', '/payments/counter', {
      purpose: 'home_visit',
      referenceId: held.id,
      method: 'cash',
    }).expect(400);
    await call(admin, 'post', '/payments/counter', {
      purpose: 'appointment',
      referenceId: held.appointmentId,
      method: 'cash',
    }).expect(400);

    await payInApp(app, patient.token, 'home_visit', held.id);
    const booked = await get(held.id);
    expect(booked).toMatchObject({ status: 'booked', paymentStatus: 'paid', paid: 1450 });
    expect(booked.verificationCode).toMatch(/^\d{4}$/);
    expect(booked.terms).toMatchObject({ canCancel: true, cancelRefund: 1450, cancelFee: 0 });
    // Staff and the doctor never see the code: they hear it at the door.
    const forStaff = await get(held.id, admin);
    expect(forStaff.verificationCode).toBeUndefined();
    expect(forStaff).toMatchObject({
      patient: { name: 'Asha Rao', gender: 'female' },
      contactPhone: '9876543210',
      fullAddress: expect.stringContaining('Koregaon Park'),
      mapsUrl: expect.stringContaining('google.com/maps'),
      actions: { confirm: true },
    });

    // Not at the front desk, not in the clinic's live queue.
    const desked = (await call(desk, 'get', '/front-desk/today?search=Asha').expect(200)).body.data.arrivals;
    expect(desked).toHaveLength(0);
    await call(admin, 'patch', `/appointments/${held.appointmentId}/status`, { status: 'checked_in' }).expect(
      400,
    );
    // In the Home visits queue instead: the doctor sees their own.
    const queue = (await call(doctor, 'get', '/home-visits').expect(200)).body.data;
    expect(queue.map((v: { id: string }) => v.id)).toEqual([held.id]);
    expect(await InboxModel.countDocuments({ event: 'home_visit.booked' })).toBe(2); // patient and doctor
  });

  it('runs from confirmed to done with the code at the door, then the same prescription and invoice', async () => {
    const id = await bookPaid();
    // The doctor can't leave before the hospital confirms the route.
    await toToday(id);
    await call(doctor, 'post', `/home-visits/${id}/on-the-way`).expect(400);
    await call(admin, 'post', `/home-visits/${id}/confirm`, { routeNote: 'Via North Main Road' }).expect(200);
    await call(doctor, 'post', `/home-visits/${id}/on-the-way`).expect(200);

    const { verificationCode, appointmentId } = await get(id);
    const wrong = verificationCode === '0000' ? '1111' : '0000';
    await call(doctor, 'post', `/home-visits/${id}/reached`, { code: wrong }).expect(400);
    // Only staff may let the doctor in without the code.
    await call(doctor, 'post', `/home-visits/${id}/reached`, { overrideReason: 'Patient lost phone' }).expect(
      403,
    );
    const reached = (
      await call(doctor, 'post', `/home-visits/${id}/reached`, { code: verificationCode }).expect(200)
    ).body.data;
    expect(reached).toMatchObject({ status: 'reached', codeVerified: true, actions: { complete: true } });
    expect((await get(id)).verificationCode).toBeUndefined();

    // The doctor writes the prescription and marks it done, exactly as for a clinic visit.
    const done = await call(doctor, 'post', `/visits/${appointmentId}/finish`, { prescription }).expect(200);
    expect(done.body.data.appointment).toMatchObject({
      mode: 'home_visit',
      status: 'completed',
      hasPrescription: true,
    });
    expect(await get(id)).toMatchObject({
      status: 'completed',
      hasPrescription: true,
      followUpDate: prescription.followUpDate,
    });
    // The 24-hour window to amend it, the PDF, and the patient's prescription list.
    await call(doctor, 'patch', `/visits/${appointmentId}`, {
      prescription: { ...prescription, advice: 'Rest' },
    }).expect(200);
    await call(patient, 'get', `/visits/${appointmentId}/prescription.pdf`).expect(200);
    // Done, the visit stays in its doctor's queue with "Prescription" for the edit window.
    const queue = (await call(doctor, 'get', '/home-visits').expect(200)).body.data;
    expect(queue).toMatchObject([{ id, status: 'completed', actions: { prescribe: true } }]);
    expect(Date.parse(queue[0].prescriptionEditableUntil) - Date.now()).toBeGreaterThan(23 * 60 * MIN);
    // Staff see it, but only the visit's doctor writes the prescription.
    expect((await get(id, admin)).actions.prescribe).toBe(false);
    // With the patient's other completed visits, opening the same visit page (prescription, tests).
    const completed = (await call(patient, 'get', '/appointments/mine?scope=completed').expect(200)).body
      .data;
    expect(completed).toMatchObject([{ id: appointmentId, mode: 'home_visit', hasPrescription: true }]);
    // Not while under way: those stay on the Home visits page.
    expect((await call(patient, 'get', '/appointments/mine?scope=upcoming').expect(200)).body.data).toEqual(
      [],
    );
    const list = (await call(patient, 'get', '/visits/prescriptions/mine').expect(200)).body.data;
    expect(list).toMatchObject([{ mode: 'home_visit', diagnosis: 'Viral fever' }]);
    // The invoice: consultation and home-visit fee as lines.
    const [{ paymentId }] = (await get(id)).invoices;
    const pdf = await call(patient, 'get', `/payments/${paymentId}/receipt.pdf`).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it('shows the exact refund before cancelling, and keeps one late-cancellation fee at most', async () => {
    const early = await bookPaid('14:00');
    expect((await get(early)).terms).toMatchObject({ cancelRefund: 1300, cancelFee: 0 });
    await call(patient, 'post', `/home-visits/${early}/cancel`, {}).expect(200);
    expect(await refunds(early)).toBe(1300);

    const late = await bookPaid('15:00');
    await toToday(late, 120); // inside the 6 free hours
    expect((await get(late)).terms).toMatchObject({
      cancelRefund: 1100,
      cancelFee: 200,
      cancelFeeReason: 'late_cancellation',
    });
    const cancelled = (await call(patient, 'post', `/home-visits/${late}/cancel`, {}).expect(200)).body.data;
    expect(cancelled.cancellation).toMatchObject({ fee: 200, feeReason: 'late_cancellation', refund: 1100 });
    expect(await refunds(late)).toBe(1100);
  });

  it("on the hospital's side: a free new time, or everything back with the home-visit fee", async () => {
    const id = await bookPaid();
    const missed = (
      await call(admin, 'post', `/home-visits/${id}/missed`, {
        by: 'hospital',
        reason: 'Doctor called to an emergency',
      }).expect(200)
    ).body.data;
    expect(missed.miss).toMatchObject({ by: 'hospital', validUntil: addHospitalDays(tomorrow, 2) });
    const terms = (await get(id)).terms;
    expect(terms).toMatchObject({
      canReschedule: true,
      rescheduleFree: true,
      cancelRefund: 1300,
      cancelFee: 0,
    });

    // A new time, free and not counted.
    const moved = (
      await call(patient, 'post', `/home-visits/${id}/reschedule`, { date: tomorrow, time: '16:00' }).expect(
        200,
      )
    ).body.data;
    expect(moved).toMatchObject({ status: 'booked', time: '16:00', rescheduleCount: 0, paid: 1300 });

    // Again on the hospital's side, and this time the patient takes the full refund.
    await call(doctor, 'post', `/home-visits/${id}/missed`, {
      by: 'hospital',
      reason: 'Car broke down',
    }).expect(200);
    await call(patient, 'post', `/home-visits/${id}/cancel`, {}).expect(200);
    expect(await refunds(id)).toBe(1300);
  });

  it("on the patient's side: one missed-visit fee, credit usable until the last valid day, then the rest back", async () => {
    const id = await bookPaid();
    await confirmAndGo(id);
    await call(doctor, 'post', `/home-visits/${id}/missed`, {
      by: 'patient',
      reason: 'Nobody answered the door',
    }).expect(200);
    const v = await get(id);
    expect(v.terms).toMatchObject({
      canReschedule: true,
      rescheduleFree: true,
      cancelRefund: 1000,
      cancelFee: 300,
    });
    const lastDay = v.miss.validUntil as string;
    expect(v.terms.rescheduleUntil).toBe(lastDay);

    // The credit pays for a new time within the window, at no extra charge; not after it.
    await call(patient, 'post', `/home-visits/${id}/reschedule`, {
      date: addHospitalDays(lastDay, 1),
      time: '14:00',
    }).expect(400);
    await call(patient, 'post', `/home-visits/${id}/reschedule`, { date: tomorrow, time: '15:00' }).expect(
      200,
    );
    // Calling it off later still keeps that one fee, never another on top.
    await toToday(id, 60);
    expect((await get(id)).terms).toMatchObject({
      cancelFee: 300,
      cancelFeeReason: 'missed_visit',
      cancelRefund: 1000,
    });

    // Missed again and not used: reminded before the last day, then closed with the rest refunded.
    await call(admin, 'post', `/home-visits/${id}/confirm`, {}).expect(200);
    await call(doctor, 'post', `/home-visits/${id}/on-the-way`).expect(200);
    await call(doctor, 'post', `/home-visits/${id}/missed`, { by: 'patient', reason: 'Not home' }).expect(
      200,
    );
    const daytime = new Date(`${addHospitalDays(hospitalToday(), 1)}T05:30:00Z`); // 11:00 in the hospital
    await HomeVisitModel.updateOne({ _id: id }, { 'miss.at': new Date(Date.now() - 24 * 60 * MIN) });
    await homeVisitService.sweep(daytime);
    expect(await InboxModel.countDocuments({ event: 'home_visit.validity_reminder' })).toBeGreaterThan(0);

    await HomeVisitModel.updateOne({ _id: id }, { 'miss.validUntil': addHospitalDays(hospitalToday(), -1) });
    await homeVisitService.sweep();
    expect(await get(id)).toMatchObject({ status: 'expired', cancellation: { fee: 300, refund: 1000 } });
    expect(await refunds(id)).toBe(1000);
  });

  it('lets an unpaid hold go, and counts a visit nobody recorded as missed on the hospital side', async () => {
    const unpaid = (await book('13:00').expect(201)).body.data;
    await HomeVisitModel.updateOne({ _id: unpaid.id }, { holdExpiresAt: new Date(Date.now() - 1000) });
    await homeVisitService.sweep();
    expect(await get(unpaid.id)).toMatchObject({ status: 'cancelled' });
    expect((await AppointmentModel.findById(unpaid.appointmentId).lean().exec())!.holdsSlot).toBe(false);

    const id = await bookPaid('14:00');
    await toToday(id, -4 * 60);
    await homeVisitService.sweep();
    expect(await get(id)).toMatchObject({
      status: 'missed',
      miss: { by: 'hospital' },
      terms: { cancelFee: 0, cancelRefund: 1300 },
    });
    // The clinic's grace rule never touches home visits.
    await appointmentService.sweep();
    expect(
      (await AppointmentModel.findOne({ mode: 'home_visit', status: 'booked' }).lean().exec()) ?? null,
    ).toBeNull();
  });

  it("tells the patient's open app at once when the visit changes (live updates)", async () => {
    const id = await bookPaid();
    const server = app.listen(0);
    const { port } = server.address() as { port: number };
    const controller = new AbortController();
    try {
      const stream = await fetch(`http://127.0.0.1:${port}/api/v1/live`, {
        headers: { Authorization: `Bearer ${patient.token}` },
        signal: controller.signal,
      });
      expect(stream.headers.get('content-type')).toContain('text/event-stream');
      const reader = stream.body!.getReader();
      const decoder = new TextDecoder();
      await reader.read(); // the opening "retry:" line
      await call(admin, 'post', `/home-visits/${id}/confirm`, {}).expect(200);
      let text = '';
      while (!text.includes('event: invalidate')) text += decoder.decode((await reader.read()).value);
      expect(text).toContain('"home-visits"');
      // Nobody else's stream is told, and an anonymous one is refused.
      expect((await fetch(`http://127.0.0.1:${port}/api/v1/live`)).status).toBe(401);
    } finally {
      controller.abort();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('keeps a home sample collection apart: linking checks the booking, nothing cascades', async () => {
    const id = await bookPaid();
    await call(patient, 'put', `/home-visits/${id}/home-collection`, {
      bookingId: '64b7f0c2a1b2c3d4e5f60718',
    }).expect(404);
    await call(admin, 'put', `/home-visits/${id}/home-collection`, {
      bookingId: '64b7f0c2a1b2c3d4e5f60718',
    }).expect(403);
  });

  it('shows the house-call settings to staff and their own visits to the patient', async () => {
    const settings = (await call(admin, 'get', '/home-visits/settings').expect(200)).body.data;
    expect(settings).toMatchObject({
      defaultFee: 500,
      visitMinutes: 30,
      travelBufferMinutes: 30,
      minNoticeHours: 3,
      freeCancellationHours: 6,
      lateCancellationFee: 200,
      missedVisitFee: 300,
      validityDays: 2,
    });
    expect(settings.areas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ pincode: '411001', area: 'Koregaon Park', branchId }),
        expect.objectContaining({ pincode: '411028', area: 'Hadapsar', branchId: otherBranchId, fee: 350 }),
      ]),
    );
    await call(patient, 'get', '/home-visits/settings').expect(403);
    await call(desk, 'get', '/home-visits/settings').expect(403);

    expect((await call(patient, 'get', '/home-visits/mine').expect(200)).body).toMatchObject({
      data: [],
      meta: { total: 0 },
    });
    const id = await bookPaid();
    const mine = await call(patient, 'get', '/home-visits/mine').expect(200);
    expect(mine.body.meta).toMatchObject({ page: 1, total: 1 });
    expect(mine.body.data[0]).toMatchObject({
      id,
      status: 'booked',
      date: tomorrow,
      time: '14:00',
      doctor: expect.objectContaining({ id: doctorId }),
    });
    await call(admin, 'get', '/home-visits/mine').expect(403);
    await call(patient, 'get', '/home-visits/mine?scope=nope').expect(422);
  });

  it('is marked done by its doctor once they are at the door', async () => {
    const id = await bookPaid();
    // Not before the doctor has reached the patient.
    await call(doctor, 'post', `/home-visits/${id}/complete`).expect(400);
    await confirmAndGo(id);
    const { verificationCode } = await get(id);
    await call(doctor, 'post', `/home-visits/${id}/reached`, { code: verificationCode }).expect(200);

    await call(patient, 'post', `/home-visits/${id}/complete`).expect(403);
    const done = await call(doctor, 'post', `/home-visits/${id}/complete`).expect(200);
    expect(done.body.data).toMatchObject({ id, status: 'completed' });
    expect(await get(id)).toMatchObject({ status: 'completed' });
    const again = await call(doctor, 'post', `/home-visits/${id}/complete`).expect(400);
    expect(again.body.error.message).toMatch(/already marked done/);
  });

  it('books a home visit and a home collection as one booking, paid once, each going its own way', async () => {
    const testId = await make('/diagnostics/tests', {
      name: 'Complete blood count',
      code: 'CBC',
      category: 'Pathology',
      price: 400,
      sampleType: 'Blood (EDTA)',
      turnaroundHours: 12,
      branchIds: [branchId],
      homeCollection: true,
    });
    await call(admin, 'patch', '/home-collection/settings', {
      areas: [
        { pincode: '411001', area: 'Koregaon Park', city: 'Pune', branchId, extraCharge: 0, isActive: true },
      ],
    }).expect(200);
    await make('/home-collection/technicians', {
      name: 'Suresh Patil',
      phone: '+91 90000 00001',
      employeeCode: 'PHL-01',
      branchId,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '20:00' })),
    });
    const collection = (
      await call(patient, 'post', '/home-collection/bookings', {
        idempotencyKey: crypto.randomUUID(),
        testIds: [testId],
        patientDetails: {
          name: 'Asha Rao',
          phone: '+91 98765 43210',
          gender: 'female',
          dateOfBirth: '1960-05-01',
        },
        address,
        date: tomorrow,
        slotStart: '08:00',
        paymentMode: 'online',
        preparationAcknowledged: true,
      }).expect(201)
    ).body.data;
    expect(collection.status).toBe('pending_payment');
    const visit = (await book().expect(201)).body.data;

    const both = (
      await call(patient, 'post', '/bookings', {
        appointmentId: visit.appointmentId,
        homeCollectionId: collection.id,
      }).expect(201)
    ).body.data;
    const total = visit.pricing.total + collection.pricing.total;
    expect(both).toMatchObject({
      doctorAt: 'home',
      testsAt: 'home',
      homeVisit: { id: visit.id, paymentStatus: 'unpaid' },
      homeCollection: { id: collection.id, tests: [{ id: testId }], paymentStatus: 'unpaid' },
      money: { total, due: total, paid: 0 },
    });
    expect(both.labOrder).toBeUndefined();
    // Once only.
    await call(patient, 'post', '/bookings', {
      appointmentId: visit.appointmentId,
      homeCollectionId: collection.id,
    }).expect(409);

    // One online payment for both.
    await payBillInApp(app, patient.token, [
      { purpose: 'home_visit', referenceId: visit.id },
      { purpose: 'home_collection', referenceId: collection.id },
    ]);
    const paid = (await call(patient, 'get', `/bookings/${both.id}`).expect(200)).body.data;
    expect(paid).toMatchObject({
      homeVisit: { paymentStatus: 'paid' },
      homeCollection: { status: 'confirmed', paymentStatus: 'paid' },
      money: { total, paid: total, due: 0 },
    });
    expect((await call(patient, 'get', '/bookings/mine').expect(200)).body.data).toHaveLength(1);

    // The collection alone is called off: its own share comes back, the visit stays.
    const home = await call(patient, 'get', `/home-collection/bookings/${collection.id}`).expect(200);
    expect(home.body.data.paidAmount).toBe(collection.pricing.total);
    await call(patient, 'post', `/home-collection/bookings/${collection.id}/cancel`, {
      reason: 'Plans changed',
    }).expect(200);
    const after = (await call(patient, 'get', `/bookings/${both.id}`).expect(200)).body.data;
    expect(after.homeCollection.status).toBe('cancelled');
    expect(after.money.refunded + after.money.refundPending).toBeGreaterThan(0);
    expect(after.homeVisit.status).not.toBe('cancelled');
  });

  it('books a doctor at the hospital with tests collected at home, as one booking paid once', async () => {
    const testId = await make('/diagnostics/tests', {
      name: 'Complete blood count',
      code: 'CBC',
      category: 'Pathology',
      price: 400,
      sampleType: 'Blood (EDTA)',
      turnaroundHours: 12,
      branchIds: [branchId],
      homeCollection: true,
    });
    await call(admin, 'patch', '/home-collection/settings', {
      areas: [
        { pincode: '411001', area: 'Koregaon Park', city: 'Pune', branchId, extraCharge: 0, isActive: true },
      ],
    }).expect(200);
    await make('/home-collection/technicians', {
      name: 'Suresh Patil',
      phone: '+91 90000 00001',
      employeeCode: 'PHL-01',
      branchId,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '20:00' })),
    });
    // The collection first, as the booking page does, then the clinic visit.
    const collection = (
      await call(patient, 'post', '/home-collection/bookings', {
        idempotencyKey: crypto.randomUUID(),
        testIds: [testId],
        patientDetails: {
          name: 'Asha Rao',
          phone: '+91 98765 43210',
          gender: 'female',
          dateOfBirth: '1960-05-01',
        },
        address,
        date: tomorrow,
        slotStart: '08:00',
        paymentMode: 'online',
        preparationAcknowledged: true,
      }).expect(201)
    ).body.data;
    const visit = (
      await call(patient, 'post', '/appointments', {
        doctorId: clinicOnlyId,
        date: tomorrow,
        time: '10:00',
      }).expect(201)
    ).body.data;

    const both = (
      await call(patient, 'post', '/bookings', {
        appointmentId: visit.id,
        homeCollectionId: collection.id,
      }).expect(201)
    ).body.data;
    const total = visit.fee + collection.pricing.total;
    expect(both).toMatchObject({
      doctorAt: 'hospital',
      testsAt: 'home',
      appointment: { id: visit.id },
      homeCollection: { id: collection.id, paymentStatus: 'unpaid' },
      money: { total },
    });
    expect(both.labOrder).toBeUndefined();

    // One online payment for both: the bill takes a home part beside a clinic visit.
    await payBillInApp(app, patient.token, [
      ...(visit.status === 'pending_payment'
        ? [{ purpose: 'appointment' as const, referenceId: visit.id }]
        : []),
      { purpose: 'home_collection', referenceId: collection.id },
    ]);
    const paid = (await call(patient, 'get', `/bookings/${both.id}`).expect(200)).body.data;
    expect(paid).toMatchObject({
      homeCollection: { status: 'confirmed', paymentStatus: 'paid' },
      money: { total, due: 0 },
    });

    // The collection alone is called off: the clinic visit stays.
    await call(patient, 'post', `/home-collection/bookings/${collection.id}/cancel`, {
      reason: 'Plans changed',
    }).expect(200);
    const after = (await call(patient, 'get', `/bookings/${both.id}`).expect(200)).body.data;
    expect(after.homeCollection.status).toBe('cancelled');
    expect(after.appointment.status).not.toBe('cancelled');
  });

  it('lets visitors check a PIN code and see free times before signing in, but nothing personal', async () => {
    const guest = (path: string) => request(app).get(`/api/v1${path}`);
    expect((await guest('/home-visits/config').expect(200)).body.data.enabled).toBe(true);
    const covered = (await guest('/home-visits/serviceability?pincode=411001').expect(200)).body.data;
    expect(covered).toMatchObject({
      serviceable: true,
      branches: [expect.objectContaining({ id: branchId })],
    });
    const slots = (await guest(`/home-visits/availability?doctorId=${doctorId}&date=${tomorrow}`).expect(200))
      .body.data.slots as { time: string; available: boolean }[];
    expect(slots.some((s) => s.available)).toBe(true);

    const id = await bookPaid();
    // Times around a booked visit, the price and the visit itself are for signed-in people.
    await guest(`/home-visits/availability?doctorId=${doctorId}&date=${tomorrow}&visitId=${id}`).expect(401);
    await guest(`/home-visits/quote?doctorId=${doctorId}&date=${tomorrow}&pincode=411001`).expect(401);
    await guest(`/home-visits/${id}`).expect(401);
    await guest('/home-visits/mine').expect(401);
    await request(app).post('/api/v1/home-visits').send({}).expect(401);
  });

  it('books from the booking form: details, membership choice and the lead go with it, lab tests linked and paid once', async () => {
    const testId = await make('/diagnostics/tests', {
      name: 'Complete blood count',
      code: 'CBC',
      category: 'Pathology',
      price: 400,
      sampleType: 'Blood (EDTA)',
      turnaroundHours: 12,
      branchIds: [branchId],
    });
    const sessionId = crypto.randomUUID();
    const me = { mobile: (await UserModel.findById(patient.id).lean().exec())!.mobile! };
    await call(patient, 'put', '/leads/session', {
      sessionId,
      name: 'Asha Rao',
      phone: me.mobile,
      step: 'membership',
      serviceType: 'home_visit',
    }).expect(200);

    const tests = (
      await call(patient, 'post', '/diagnostics/orders', {
        branchId,
        testIds: [testId],
        date: tomorrow,
      }).expect(201)
    ).body.data;
    const visit = (
      await book('14:00', {
        intake: {
          name: 'Asha Rao',
          fatherName: 'Mohan Rao',
          age: 66,
          phone: me.mobile,
          address: 'Flat 4B, Lane 5, Koregaon Park, Pune',
          illness: 'Fever and weakness for 3 days',
        },
        membership: 'none',
        leadSessionId: sessionId,
      }).expect(201)
    ).body.data;
    expect(visit).toMatchObject({
      status: 'pending_payment',
      pricing: { consultationFee: 800, homeVisitFee: 500 },
    });
    const appointment = await AppointmentModel.findById(visit.appointmentId).lean().exec();
    expect(appointment?.intake).toMatchObject({ fatherName: 'Mohan Rao', age: 66 });
    const lead = await LeadModel.findOne({ sessionId }).lean().exec();
    expect(lead?.booking).toMatchObject({ purpose: 'home_visit', amount: 1300 });

    // A doctor at home with tests at the hospital lab: one booking, two parts.
    const both = (
      await call(patient, 'post', '/bookings', {
        appointmentId: visit.appointmentId,
        labOrderId: tests.id,
      }).expect(201)
    ).body.data;
    expect(both).toMatchObject({ doctorAt: 'home', testsAt: 'lab', money: { total: 1300 + tests.total } });

    await payBillInApp(app, patient.token, [
      { purpose: 'home_visit', referenceId: visit.id },
      { purpose: 'lab_order', referenceId: tests.id },
    ]);
    expect(await get(visit.id)).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect((await LeadModel.findOne({ sessionId }).lean().exec())?.status).toBe('converted');
    // Not a front-desk pair: the doctor is not at the hospital.
    const paid = (await call(patient, 'get', `/bookings/${both.id}`).expect(200)).body.data;
    expect(paid.money).toMatchObject({ due: 0 });
  });

  it("links the patient's own home sample collection, and unlinks it", async () => {
    const id = await bookPaid();
    // A home collection booking of theirs, at the same address.
    const testId = await make('/diagnostics/tests', {
      name: 'Complete blood count',
      code: 'CBC',
      category: 'Pathology',
      price: 400,
      sampleType: 'Blood (EDTA)',
      turnaroundHours: 12,
      branchIds: [branchId],
      homeCollection: true,
    });
    await call(admin, 'patch', '/home-collection/settings', {
      areas: [
        { pincode: '411001', area: 'Koregaon Park', city: 'Pune', branchId, extraCharge: 0, isActive: true },
      ],
    }).expect(200);
    await make('/home-collection/technicians', {
      name: 'Suresh Patil',
      phone: '+91 90000 00001',
      employeeCode: 'PHL-01',
      branchId,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '20:00' })),
    });
    const booked = await call(patient, 'post', '/home-collection/bookings', {
      idempotencyKey: crypto.randomUUID(),
      testIds: [testId],
      patientDetails: {
        name: 'Asha Rao',
        phone: '+91 98765 43210',
        gender: 'female',
        dateOfBirth: '1960-05-01',
      },
      address,
      date: tomorrow,
      slotStart: '08:00',
      paymentMode: 'cash_on_collection',
      preparationAcknowledged: true,
    });
    expect(booked.body).toMatchObject({ success: true, data: { status: 'confirmed' } });
    const collection = booked.body.data;

    const linked = await call(patient, 'put', `/home-visits/${id}/home-collection`, {
      bookingId: collection.id,
    }).expect(200);
    expect(linked.body.data.homeCollection).toMatchObject({
      id: collection.id,
      bookingNo: collection.bookingNo,
      date: tomorrow,
      slotStart: '08:00',
    });
    expect((await get(id)).homeCollection).toMatchObject({ id: collection.id });
    await call(patient, 'put', `/home-visits/${id}/home-collection`, { bookingId: 'nope' }).expect(422);

    await call(admin, 'delete', `/home-visits/${id}/home-collection`).expect(403);
    const unlinked = await call(patient, 'delete', `/home-visits/${id}/home-collection`).expect(200);
    expect(unlinked.body.data).toMatchObject({ id });
    expect(unlinked.body.data.homeCollection).toBeUndefined();
    // Nothing cascades: the collection itself is untouched.
    expect(
      (await call(patient, 'get', `/home-collection/bookings/${collection.id}`).expect(200)).body.data.status,
    ).toBe('confirmed');
  });
});
