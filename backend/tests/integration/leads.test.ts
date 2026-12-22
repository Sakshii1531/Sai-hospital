import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { LeadModel } from '../../src/modules/leads/lead.model.js';
import { leadService } from '../../src/modules/leads/index.js';
import { MembershipModel } from '../../src/modules/memberships/membership.model.js';
import { ConsultationModel } from '../../src/modules/teleconsult/teleconsult.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };

describe('the booking form: leads, memberships and refused payments', () => {
  let admin: Who;
  let patient: Who;
  let mobile: string;
  let doctorId: string;
  let branchId: string;
  let cbc: string;
  let memberNo: string;
  let goldId: string;
  const tomorrow = addHospitalDays(hospitalToday(), 1);

  const call = (who: Who | null, method: 'get' | 'post' | 'patch' | 'put', path: string, body?: object) => {
    const agent = request(app);
    const req = agent[method](`/api/v1${path}`);
    if (who) void req.set({ Authorization: `Bearer ${who.token}` });
    return body ? req.send(body) : req;
  };
  const login = async (email: string): Promise<Who> => {
    const res = await signIn(app, email);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const make = async (path: string, body: object) =>
    (await call(admin, 'post', path, body).expect(201)).body.data.id as string;

  const intake = () => ({
    name: 'Asha Rao',
    fatherName: 'Mohan Rao',
    age: 34,
    phone: mobile,
    address: '12 Lake Road, Bhopal',
    illness: 'Fever for 3 days',
  });
  const save = (sessionId: string, extra: object = {}, who: Who | null = null) =>
    call(who, 'put', '/leads/session', { sessionId, ...intake(), step: 'details', ...extra });
  const leads = async (query = '') => (await call(admin, 'get', `/leads${query}`).expect(200)).body.data;
  const book = (extra: object = {}) =>
    call(patient, 'post', '/appointments', { doctorId, date: tomorrow, time: '10:00', ...extra });
  const checkout = async (referenceId: string, purpose = 'appointment') =>
    (await call(patient, 'post', '/payments/checkout', { purpose, referenceId }).expect(201)).body.data
      .paymentId as string;
  const complete = (paymentId: string, outcome: 'success' | 'failure') =>
    call(patient, 'post', `/payments/mock/${paymentId}/complete`, { outcome }).expect(200);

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
    mobile = newMobile().replace(/^7/, '9');
    await UserModel.create({ name: 'Asha Rao', email: 'asha@example.com', role: 'patient', mobile });
    patient = await login('asha@example.com');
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
    doctorId = await make('/doctors', {
      name: 'Dr. Rohan Mehta',
      branchId,
      departmentId: await make('/departments', { name: 'General Medicine' }),
      qualification: 'MBBS',
      experienceYears: 5,
      consultationFee: 700,
      slotMinutes: 20,
      offersVideo: true,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
    });
    goldId = await make('/memberships/plans', {
      name: 'Gold',
      price: 1999,
      validityDays: 365,
      benefits: [{ key: 'consultation_discount', type: 'percent', value: 20 }],
    });
    const sold = await call(admin, 'post', '/memberships', {
      patientId: patient.id,
      planId: goldId,
      method: 'cash',
    }).expect(201);
    memberNo = sold.body.data.memberNo;
  });

  afterEach(() => {
    env.RAZORPAY_KEY_ID = keys.id;
    env.RAZORPAY_KEY_SECRET = keys.secret;
  });

  it('keeps a visitor who has not signed in, with their last step, and tells them nothing back', async () => {
    const session = randomUUID();
    const res = await save(session).expect(200);
    expect(res.body.data).toEqual({ saved: true });
    await save(session, { serviceType: 'doctor', doctorId, step: 'schedule' }).expect(200);

    const [lead, ...rest] = await leads();
    expect(rest).toEqual([]);
    expect(lead).toMatchObject({
      name: 'Asha Rao',
      fatherName: 'Mohan Rao',
      phone: mobile,
      status: 'in_progress',
      step: 'schedule',
      serviceType: 'doctor',
      doctor: { id: doctorId, name: 'Dr. Rohan Mehta' },
      attempts: 1,
      hasAccount: false,
    });

    // Another service was chosen: the doctor goes.
    await save(session, { serviceType: 'lab_test', testIds: [cbc], step: 'service' }).expect(200);
    const [changed] = await leads();
    expect(changed.doctor).toBeUndefined();
    expect(changed.tests).toEqual([{ id: cbc, name: 'Complete Blood Count' }]);

    await LeadModel.updateMany({}, { lastActivityAt: new Date(Date.now() - 31 * 60_000) });
    expect((await leads('?status=abandoned'))[0].status).toBe('abandoned');
    expect(await leads('?status=in_progress')).toEqual([]);

    // Patients can't read the list, and staff trying the form are not leads.
    await call(patient, 'get', '/leads').expect(403);
    await call(null, 'get', '/leads').expect(401);
    expect((await save(randomUUID(), {}, admin).expect(200)).body.data.saved).toBe(false);
  });

  it('keeps one open lead per phone, however it is written, and counts the attempts', async () => {
    await save(randomUUID()).expect(200);
    await save(randomUUID(), { phone: `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`, step: 'service' });
    expect(await leads()).toMatchObject([{ phone: mobile, attempts: 2, step: 'service' }]);

    // A wrong number corrected to one that has a lead already: the two become one.
    const session = randomUUID();
    await save(session, { phone: '8800000001' }).expect(200);
    expect(await leads()).toHaveLength(2);
    await save(session).expect(200);
    expect(await leads()).toHaveLength(1);

    // Many tabs at once still make one.
    await Promise.all([1, 2, 3, 4].map(() => save(randomUUID(), { phone: '8800000002' }).expect(200)));
    expect(await leads('?search=8800000002')).toHaveLength(1);
    expect(await leads('?search=88000%2000002')).toHaveLength(1);
  });

  it('converts by itself once paid, and shows a refused payment until then', async () => {
    const session = randomUUID();
    await save(session, { serviceType: 'doctor', doctorId }).expect(200);
    const booked = (await book({ intake: intake(), membership: 'none', leadSessionId: session }).expect(201))
      .body.data;
    expect(booked).toMatchObject({
      status: 'pending_payment',
      fee: 700,
      intake: { fatherName: 'Mohan Rao', age: 34 },
    });
    expect((await leads())[0]).toMatchObject({
      status: 'payment_pending',
      step: 'payment',
      amount: 700,
      hasAccount: true,
    });

    await complete(await checkout(booked.id), 'failure');
    expect((await leads('?status=payment_failed'))[0].status).toBe('payment_failed');

    await complete(await checkout(booked.id), 'success');
    expect((await leads('?status=converted'))[0]).toMatchObject({
      status: 'converted',
      convertedAt: expect.any(String),
    });
    expect(await leads('?status=open')).toEqual([]);

    // A save still on its way doesn't bring it back; a new booking is a new lead.
    expect((await save(session).expect(200)).body.data.saved).toBe(false);
    expect(await leads('?status=open')).toEqual([]);
    await save(randomUUID()).expect(200);
    expect(await leads('?status=open')).toHaveLength(1);
  });

  it('converts when nothing is to pay, or when the patient books another way', async () => {
    await call(admin, 'patch', `/memberships/plans/${goldId}`, {
      benefits: [{ key: 'consultation_discount', type: 'flat', value: 5000 }],
    }).expect(200);
    await MembershipModel.updateMany(
      {},
      { benefits: [{ key: 'consultation_discount', type: 'flat', value: 5000 }] },
    );
    const session = randomUUID();
    await save(session, { serviceType: 'doctor' }).expect(200);
    const free = (await book({ membership: memberNo, leadSessionId: session }).expect(201)).body.data;
    // A discount larger than the fee: free, never below zero.
    expect(free).toMatchObject({ status: 'booked', discount: 700, fee: 0, paymentStatus: 'waived' });
    expect(await leads('?status=converted')).toHaveLength(1);

    await save(randomUUID(), { serviceType: 'lab_test' }, patient).expect(200);
    const order = (
      await call(patient, 'post', '/diagnostics/orders', { branchId, testIds: [cbc], date: tomorrow }).expect(
        201,
      )
    ).body.data;
    await complete(await checkout(order.id, 'lab_order'), 'success');
    expect(await leads('?status=converted')).toHaveLength(2);
  });

  it('lets a slot go soon after a refused payment, with a moment to try again', async () => {
    const visit = (await book().expect(201)).body.data;
    await complete(await checkout(visit.id), 'failure');
    const held = await AppointmentModel.findById(visit.id).lean();
    const minutes = (held!.holdExpiresAt!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(4);
    expect(minutes).toBeLessThanOrEqual(5);
    await book().expect(409);

    // A second refusal doesn't extend it.
    const soon = new Date(Date.now() + 60_000);
    await AppointmentModel.updateOne({ _id: visit.id }, { holdExpiresAt: soon });
    await complete(await checkout(visit.id), 'failure');
    expect((await AppointmentModel.findById(visit.id).lean())!.holdExpiresAt).toEqual(soon);

    await AppointmentModel.updateOne({ _id: visit.id }, { holdExpiresAt: new Date(Date.now() - 1000) });
    await book().expect(201);

    const video = (
      await call(patient, 'post', '/teleconsult/consultations', {
        doctorId,
        date: tomorrow,
        time: '12:00',
        symptoms: 'Cough',
        intake: intake(),
      }).expect(201)
    ).body.data;
    expect(video.appointment.intake.illness).toBe('Fever for 3 days');
    await ConsultationModel.updateOne(
      { _id: video.id },
      { holdExpiresAt: new Date(Date.now() + 10 * 60_000) },
    );
    await complete(await checkout(video.appointment.id), 'failure');
    const consultation = await ConsultationModel.findById(video.id).lean();
    expect(consultation!.holdExpiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + 5 * 60_000);
  });

  it('checks a membership number: valid, someone else’s, unknown, ended or for a relative', async () => {
    const check = async (body: object, who = patient) =>
      (await call(who, 'post', '/memberships/check', body).expect(200)).body.data;
    expect(await check({ memberNo: ` ${memberNo.toLowerCase()} ` })).toMatchObject({
      valid: true,
      plan: 'Gold',
    });
    expect(await check({ memberNo, forFamily: true })).toMatchObject({ valid: false, reason: 'family' });
    expect(await check({ memberNo: 'MEM-AAAA-2222' })).toMatchObject({ valid: false, reason: 'not_found' });
    await call(patient, 'post', '/memberships/check', { memberNo: 'abc' }).expect(422);

    await UserModel.create({
      name: 'Vikram Joshi',
      email: 'v@example.com',
      role: 'patient',
      mobile: newMobile(),
    });
    const other = await login('v@example.com');
    const mismatch = await check({ memberNo }, other);
    expect(mismatch).toMatchObject({ valid: false, reason: 'mismatch' });
    expect(mismatch).not.toHaveProperty('plan');

    const quote = (q: string) =>
      call(patient, 'get', `/appointments/quote?doctorId=${doctorId}&date=${tomorrow}${q}`);
    expect((await quote('').expect(200)).body.data.fee).toBe(560);
    expect((await quote(`&membership=${memberNo}`).expect(200)).body.data.fee).toBe(560);
    expect((await quote('&membership=none').expect(200)).body.data).toMatchObject({
      fee: 700,
      reason: 'standard',
    });
    // The server checks again when booking, whatever the form said.
    const refused = await call(other, 'post', '/appointments', {
      doctorId,
      date: tomorrow,
      time: '10:00',
      membership: memberNo,
    }).expect(400);
    expect(refused.body.error.message).toMatch(/different account/);

    await MembershipModel.updateMany({}, { endsAt: new Date(Date.now() - 1000) });
    expect(await check({ memberNo })).toMatchObject({ valid: false, reason: 'expired' });
    await book({ membership: memberNo }).expect(400);
    await book({ membership: 'none' }).expect(201);
  });

  it('takes an age alone, and works the age out from a date of birth', async () => {
    const onlyAge = (await book({ intake: intake() }).expect(201)).body.data;
    expect(onlyAge.intake).toMatchObject({ age: 34 });
    expect(onlyAge.intake).not.toHaveProperty('dateOfBirth');
    const year = Number(hospitalToday().slice(0, 4));
    const withDob = await book({
      time: '10:20',
      intake: { ...intake(), age: 3, dateOfBirth: `${year - 40}-01-01` },
    }).expect(201);
    expect(withDob.body.data.intake.age).toBe(40);
    await book({ time: '10:40', intake: { ...intake(), age: undefined } }).expect(422);
    await book({ time: '10:40', intake: { ...intake(), age: 200 } }).expect(422);
  });

  it('lets staff mark a lead contacted, note something and close it', async () => {
    await save(randomUUID()).expect(200);
    const [lead] = await leads();
    const update = (body: object) => call(admin, 'patch', `/leads/${lead.id}`, body);
    expect((await update({ contacted: true, note: 'Will call back' }).expect(200)).body.data).toMatchObject({
      contactedAt: expect.any(String),
      note: 'Will call back',
    });
    expect((await update({ closed: true }).expect(200)).body.data.status).toBe('closed');
    // They came back: a new lead, so the old one can't be reopened beside it.
    await save(randomUUID()).expect(200);
    await update({ closed: false }).expect(409);
    await update({}).expect(422);

    await leadService.removeAllFor(patient.id, mobile);
    expect(await leads()).toEqual([]);
  });
});
