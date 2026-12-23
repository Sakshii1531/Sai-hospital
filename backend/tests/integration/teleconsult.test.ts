import { createHmac } from 'node:crypto';
import { rm } from 'node:fs/promises';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { PaymentModel } from '../../src/modules/payments/payment.model.js';
import { teleconsultService } from '../../src/modules/teleconsult/index.js';
import { ConsultationModel } from '../../src/modules/teleconsult/teleconsult.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const KEY_SECRET = 'test-razorpay-secret';
const WEBHOOK_SECRET = 'test-webhook-secret';
const PDF = Buffer.from('%PDF-1.4\n% previous prescription\n');
const MIN = 60_000;
const api = '/api/v1/teleconsult';

const daysAhead = (n: number) => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Razorpay faked: orders for any amount; refunds succeed unless told otherwise. */
let n = 0; // order ids stay unique across mocks within a test
function mockRazorpay({ refundFails = false } = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body)) as { amount: number; receipt?: string };
    n += 1;
    if (String(url).includes('/refund')) {
      if (refundFails) return new Response('{"error":"down"}', { status: 502 });
      return Response.json({ id: `rfnd_${n}`, status: 'processed', amount: body.amount });
    }
    return Response.json({
      id: `order_tc${n}`,
      amount: body.amount,
      currency: 'INR',
      receipt: body.receipt,
      status: 'created',
    });
  });
}

const signature = (orderId: string, paymentId: string) =>
  createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

async function login(email: string) {
  const res = await signIn(app, email);
  expect(res.status).toBe(200);
  return { token: res.body.data.accessToken as string, id: res.body.data.user.id as string };
}

async function account(role: 'admin' | 'patient', email: string, name = `${role} ${email.split('@')[0]}`) {
  await UserModel.create({ name, email, role, passwordHash: await hashPassword('password123') });
  return login(email);
}

type Consultation = {
  id: string;
  status: string;
  appointment: {
    id: string;
    status: string;
    paymentStatus: string;
    fee: number;
    rescheduleCount: number;
    mode: string;
  };
  canJoin: boolean;
  [key: string]: unknown;
};

describe('online video consultations', () => {
  let admin: { token: string; id: string };
  let patient: { token: string; id: string };
  let other: { token: string; id: string };
  let doctor: { token: string; id: string };
  let desk: { token: string; id: string };
  let doctorId: string;
  let branchId: string;
  let departmentId: string;
  const tomorrow = daysAhead(1);
  let payment: { id: string } | undefined;

  beforeEach(async () => {
    admin = await account('admin', 'root@example.com');
    patient = await account('patient', 'asha@example.com', 'Asha Rao');
    other = await account('patient', 'other@example.com', 'Other Patient');

    branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin.token))
        .send({ name: 'Main', code: 'main', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
        .expect(201)
    ).body.data.id;
    departmentId = (
      await request(app)
        .post('/api/v1/departments')
        .set(as(admin.token))
        .send({ name: 'General Medicine' })
        .expect(201)
    ).body.data.id;

    // A doctor role that can only run consultations, and an account for the doctor.
    const doctorRole = await request(app)
      .post('/api/v1/roles')
      .set(as(admin.token))
      .send({ name: 'Doctor', permissions: ['teleconsult.conduct'] })
      .expect(201);
    const doctorAccount = await request(app)
      .post('/api/v1/staff')
      .set(as(admin.token))
      .send({
        name: 'Dr. Meera Iyer',
        email: 'meera@example.com',
        password: 'password123',
        roleId: doctorRole.body.data.id,
      })
      .expect(201);
    const deskRole = await request(app)
      .post('/api/v1/roles')
      .set(as(admin.token))
      .send({ name: 'Teleconsult desk', permissions: ['teleconsult.manage'] })
      .expect(201);
    await request(app)
      .post('/api/v1/staff')
      .set(as(admin.token))
      .send({
        name: 'Desk',
        email: 'desk@example.com',
        password: 'password123',
        roleId: deskRole.body.data.id,
      })
      .expect(201);

    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' }));
    doctorId = (
      await request(app)
        .post('/api/v1/doctors')
        .set(as(admin.token))
        .send({
          name: 'Dr. Meera Iyer',
          branchId,
          departmentId,
          qualification: 'MBBS, MD',
          experienceYears: 10,
          consultationFee: 800,
          slotMinutes: 20,
          schedule: everyDay,
          offersVideo: true,
          userId: doctorAccount.body.data.id,
        })
        .expect(201)
    ).body.data.id;

    doctor = await login('meera@example.com');
    desk = await login('desk@example.com');
    payment = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await rm('tests/.uploads', { recursive: true, force: true });
  });

  // --- helpers ------------------------------------------------------------------------------

  async function book(
    token = patient.token,
    time = '10:00',
    date = tomorrow,
    extra: Record<string, unknown> = {},
  ) {
    return request(app)
      .post(`${api}/consultations`)
      .set(as(token))
      .send({
        doctorId,
        date,
        time,
        symptoms: 'Fever and sore throat for 3 days',
        concerns: 'Diabetic',
        ...extra,
      });
  }

  async function pay(c: Consultation, token = patient.token, paymentId = 'pay_ok') {
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    const orderId = checkout.body.data.razorpayOrderId as string;
    payment = { id: checkout.body.data.paymentId };
    return request(app)
      .post('/api/v1/payments/verify')
      .set(as(token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature(orderId, paymentId),
      });
  }

  async function bookAndPay(time = '10:00', date = tomorrow) {
    mockRazorpay();
    const booked = await book(patient.token, time, date);
    expect(booked.status).toBe(201);
    await pay(booked.body.data).then((r) => expect(r.status).toBe(200));
    return get(booked.body.data.id);
  }

  async function get(id: string, token = patient.token): Promise<Consultation> {
    const res = await request(app).get(`${api}/consultations/${id}`).set(as(token));
    expect(res.status).toBe(200);
    return res.body.data;
  }

  /** Moves a consultation (and its appointment) so it starts `minutes` from now (negative: in the past). */
  async function startIn(id: string, minutes: number) {
    const c = await ConsultationModel.findById(id).lean().exec();
    const startsAt = new Date(Date.now() + minutes * MIN);
    const endsAt = new Date(startsAt.getTime() + 20 * MIN);
    await ConsultationModel.updateOne({ _id: id }, { startsAt, endsAt }).exec();
    await AppointmentModel.updateOne(
      { _id: c!.appointmentId },
      { startsAt, endsAt, date: hospitalToday() },
    ).exec();
  }

  const events = async (userId: string, event: string) =>
    InboxModel.countDocuments({ userId, event: `teleconsult.${event}` }).exec();

  const refundCalls = (spy: ReturnType<typeof mockRazorpay>) =>
    spy.mock.calls.filter(([url]) => String(url).includes('/refund'));

  // --- tests ---------------------------------------------------------------------------------

  it('lists only doctors who take video consultations, and hides the linked account from the public', async () => {
    await request(app)
      .post('/api/v1/doctors')
      .set(as(admin.token))
      .send({
        name: 'Dr. Clinic Only',
        branchId,
        departmentId,
        qualification: 'MBBS',
        experienceYears: 3,
        consultationFee: 500,
      })
      .expect(201);
    const video = await request(app).get('/api/v1/doctors?offersVideo=true').expect(200);
    expect(video.body.data.map((d: { name: string }) => d.name)).toEqual(['Dr. Meera Iyer']);
    expect(video.body.data[0]).not.toHaveProperty('userId');
    const forAdmin = await request(app).get(`/api/v1/doctors/${doctorId}`).set(as(admin.token)).expect(200);
    expect(forAdmin.body.data.userId).toBeTruthy();
    // A doctor who doesn't do video can't be booked for it
    const clinicOnly = (await request(app).get('/api/v1/doctors?offersVideo=false').expect(200)).body.data[0]
      .id;
    const res = await request(app)
      .post(`${api}/consultations`)
      .set(as(patient.token))
      .send({ doctorId: clinicOnly, date: tomorrow, time: '10:00', symptoms: 'Cough' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/video/);
  });

  it('only links active staff accounts, one per doctor', async () => {
    const res = await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin.token))
      .send({ userId: patient.id });
    expect(res.status).toBe(400);
    const second = await request(app).post('/api/v1/doctors').set(as(admin.token)).send({
      name: 'Dr. Two',
      branchId,
      departmentId,
      qualification: 'MBBS',
      experienceYears: 2,
      consultationFee: 400,
      userId: doctor.id,
    });
    expect(second.status).toBe(409);
    // Re-saving the same link is fine; null unlinks
    await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin.token))
      .send({ userId: doctor.id })
      .expect(200);
    const unlinked = await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin.token))
      .send({ userId: null })
      .expect(200);
    expect(unlinked.body.data).not.toHaveProperty('userId');
  });

  it('runs a consultation end to end: book, pay, upload, wait, call, prescribe, complete', async () => {
    const spy = mockRazorpay();
    // 1. Book: the slot is held while the patient pays
    const booked = await book();
    expect(booked.status).toBe(201);
    const c = booked.body.data as Consultation;
    expect(c).toMatchObject({ status: 'awaiting_payment', canJoin: false });
    expect(c.appointment).toMatchObject({
      mode: 'video',
      status: 'pending_payment',
      paymentStatus: 'unpaid',
      fee: 800,
    });
    expect(c.holdExpiresAt).toBeTruthy();
    const slots = await request(app)
      .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${tomorrow}`)
      .set(as(other.token));
    expect(slots.body.data.slots.find((s: { time: string }) => s.time === '10:00').available).toBe(false);
    const payable = await request(app)
      .get(`/api/v1/payments/payable?purpose=appointment&referenceId=${c.appointment.id}`)
      .set(as(patient.token))
      .expect(200);
    expect(payable.body.data).toMatchObject({ payable: true, amount: 800, onlineOnly: true });
    expect(payable.body.data.description).toMatch(/^Video consultation/);

    // 2. Pay: confirmed, and both sides are told
    expect((await pay(c)).status).toBe(200);
    const current = await get(c.id);
    expect(current).toMatchObject({ status: 'scheduled' });
    expect(current.appointment).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(current).not.toHaveProperty('holdExpiresAt');
    expect(await events(patient.id, 'confirmed')).toBe(1);
    expect(await events(doctor.id, 'booked')).toBe(1);
    // It can't be paid twice, and a repeated confirmation (Razorpay webhook) sends nothing twice
    const again = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id });
    expect(again.status).toBe(400);
    expect(again.body.error.message).toMatch(/already paid/);
    const order = (await PaymentModel.findById(payment!.id).lean().exec())!.razorpayOrderId!;
    const webhook = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_ok', order_id: order } } },
    });
    await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', createHmac('sha256', WEBHOOK_SECRET).update(webhook).digest('hex'))
      .send(webhook)
      .expect(200);
    expect(await events(patient.id, 'confirmed')).toBe(1);
    expect(await events(doctor.id, 'booked')).toBe(1);

    // 3. Upload a previous prescription: only real PDF / JPG / PNG files
    await request(app)
      .post(`${api}/consultations/${c.id}/attachments`)
      .set(as(patient.token))
      .attach('file', Buffer.from('not a pdf'), 'notes.txt')
      .expect(400);
    const uploaded = await request(app)
      .post(`${api}/consultations/${c.id}/attachments`)
      .set(as(patient.token))
      .attach('file', PDF, 'old-prescription.pdf')
      .expect(201);
    const attachment = uploaded.body.data.attachments[0];
    expect(attachment).toMatchObject({ fileName: 'old-prescription.pdf', mimeType: 'application/pdf' });

    // The doctor sees the patient, symptoms, documents and appointment before starting
    const forDoctor = await get(c.id, doctor.token);
    expect(forDoctor.patient).toMatchObject({ name: 'Asha Rao', accountHolder: 'Asha Rao' });
    expect(forDoctor).toMatchObject({ symptoms: 'Fever and sore throat for 3 days', concerns: 'Diabetic' });
    const link = await request(app)
      .get(`${api}/consultations/${c.id}/attachments/${attachment.id}/link`)
      .set(as(doctor.token))
      .expect(200);
    expect(link.body.data.url).toContain('/files/');
    // ...and it shows in the doctor's own list
    const mine = await request(app).get(`${api}/consultations`).set(as(doctor.token)).expect(200);
    // The list loads its rows in bulk: each must match the consultation opened on its own.
    const { body: opened } = await request(app)
      .get(`${api}/consultations/${c.id}`)
      .set(as(doctor.token))
      .expect(200);
    const listed = mine.body.data.find((x: { id: string }) => x.id === c.id);
    expect({ ...listed, holdSecondsLeft: null }).toEqual({ ...opened.data, holdSecondsLeft: null });
    // From the Appointments page: the consultation of one appointment
    const byAppointment = async (id: string) =>
      (await request(app).get(`${api}/consultations?appointmentId=${id}`).set(as(doctor.token)).expect(200))
        .body.data.length;
    expect(await byAppointment(c.appointment.id)).toBe(1);
    expect(await byAppointment(c.id)).toBe(0);
    expect(mine.body.data.map((x: Consultation) => x.id)).toEqual([c.id]);

    // 4. Too early to join
    const early = await request(app)
      .post(`${api}/consultations/${c.id}/join`)
      .set(as(patient.token))
      .send({});
    expect(early.status).toBe(400);
    expect(early.body.error.message).toMatch(/You can join from/);

    // 5. At the time: the patient enters the waiting room; the doctor is told
    await startIn(c.id, 2);
    const joined = await request(app)
      .post(`${api}/consultations/${c.id}/join`)
      .set(as(patient.token))
      .send({ camera: true, microphone: true })
      .expect(200);
    expect(joined.body.data).toMatchObject({
      status: 'waiting',
      you: 'patient',
      peerOnline: false,
      pollIntervalMs: 1500,
    });
    expect(joined.body.data.iceServers[0].urls[0]).toMatch(/^stun:/);
    expect(await events(doctor.id, 'patient_waiting')).toBe(1);
    // Signalling before the call has started is refused
    await request(app)
      .post(`${api}/consultations/${c.id}/signals`)
      .set(as(patient.token))
      .send({ type: 'offer', payload: '{}' })
      .expect(409);

    // 6. The doctor joins: the call starts
    const doctorJoined = await request(app)
      .post(`${api}/consultations/${c.id}/join`)
      .set(as(doctor.token))
      .send({})
      .expect(200);
    expect(doctorJoined.body.data).toMatchObject({ status: 'in_progress', you: 'doctor', peerOnline: true });
    const doctorSeq = doctorJoined.body.data.lastSeq as number;

    // 7. WebRTC signalling: offer → answer → candidates, each delivered once, to the other side only
    await request(app)
      .post(`${api}/consultations/${c.id}/signals`)
      .set(as(doctor.token))
      .send({ type: 'offer', payload: '{"sdp":"v=0 offer"}' })
      .expect(201);
    let patientPoll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(patient.token))
      .send({ after: joined.body.data.lastSeq })
      .expect(200);
    const types = patientPoll.body.data.signals.map((s: { type: string }) => s.type);
    expect(types).toEqual(['ready', 'offer']);
    expect(patientPoll.body.data).toMatchObject({ status: 'in_progress', peerOnline: true });
    await request(app)
      .post(`${api}/consultations/${c.id}/signals`)
      .set(as(patient.token))
      .send({ type: 'answer', payload: '{"sdp":"v=0 answer"}' })
      .expect(201);
    const doctorPoll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(doctor.token))
      .send({ after: doctorSeq })
      .expect(200);
    expect(doctorPoll.body.data.signals).toEqual([
      { seq: expect.any(Number), from: 'patient', type: 'answer', payload: '{"sdp":"v=0 answer"}' },
    ]);
    patientPoll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(patient.token))
      .send({ after: patientPoll.body.data.lastSeq })
      .expect(200);
    expect(patientPoll.body.data.signals).toEqual([]); // nothing delivered twice

    // 8. Prescription: the doctor only; the patient sees it
    await request(app)
      .put(`${api}/consultations/${c.id}/prescription`)
      .set(as(patient.token))
      .send({ diagnosis: 'x' })
      .expect(403);
    await request(app)
      .put(`${api}/consultations/${c.id}/prescription`)
      .set(as(doctor.token))
      .send({})
      .expect(422);
    const rx = await request(app)
      .put(`${api}/consultations/${c.id}/prescription`)
      .set(as(doctor.token))
      .send({
        diagnosis: 'Acute pharyngitis',
        medicines: [
          {
            name: 'Paracetamol 650',
            dosage: '1 tablet',
            frequency: 'Three times a day',
            duration: '3 days',
            instructions: 'After food',
          },
        ],
        tests: [{ name: 'CBC' }],
        advice: 'Warm saline gargles',
        followUpDate: daysAhead(7),
      })
      .expect(200);
    expect(rx.body.data).toMatchObject({
      version: 1,
      patientName: 'Asha Rao',
      doctor: { name: 'Dr. Meera Iyer' },
    });
    expect(await events(patient.id, 'prescription_issued')).toBe(1);
    await request(app)
      .put(`${api}/consultations/${c.id}/prescription`)
      .set(as(doctor.token))
      .send({ diagnosis: 'Acute pharyngitis', followUpDate: daysAhead(-1) })
      .expect(400);

    // 9. Complete
    const done = await request(app)
      .post(`${api}/consultations/${c.id}/complete`)
      .set(as(doctor.token))
      .send({ notes: 'Improving' })
      .expect(200);
    expect(done.body.data).toMatchObject({
      status: 'completed',
      hasPrescription: true,
      doctorNotes: 'Improving',
    });
    expect(done.body.data.appointment.status).toBe('completed');
    expect(await events(patient.id, 'completed')).toBe(1);
    await request(app)
      .post(`${api}/consultations/${c.id}/complete`)
      .set(as(doctor.token))
      .send({})
      .expect(409);
    // The call is over: the patient's app is told to hang up, and can't rejoin
    patientPoll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(patient.token))
      .send({ after: patientPoll.body.data.lastSeq })
      .expect(200);
    expect(patientPoll.body.data.signals.map((s: { type: string }) => s.type)).toContain('hangup');
    await request(app).post(`${api}/consultations/${c.id}/join`).set(as(patient.token)).send({}).expect(400);
    // Private notes stay with the doctor; uploads are closed
    const forPatient = await get(c.id);
    expect(forPatient).not.toHaveProperty('doctorNotes');
    expect(forPatient).not.toHaveProperty('patient');
    await request(app)
      .post(`${api}/consultations/${c.id}/attachments`)
      .set(as(patient.token))
      .attach('file', PDF, 'late.pdf')
      .expect(400);

    // 10. History: prescription view, PDF and the patient's medical history
    const viewed = await request(app)
      .get(`${api}/consultations/${c.id}/prescription`)
      .set(as(patient.token))
      .expect(200);
    expect(viewed.body.data.medicines[0].name).toBe('Paracetamol 650');
    const pdf = await request(app)
      .get(`${api}/consultations/${c.id}/prescription.pdf`)
      .set(as(patient.token))
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    const history = await request(app)
      .get('/api/v1/visits/prescriptions/mine')
      .set(as(patient.token))
      .expect(200);
    expect(history.body.data).toHaveLength(1);
    const past = await request(app)
      .get(`${api}/consultations/mine?scope=past`)
      .set(as(patient.token))
      .expect(200);
    expect(past.body.data.map((x: Consultation) => x.status)).toEqual(['completed']);
    expect(refundCalls(spy)).toHaveLength(0);
  });

  it('keeps other people out', async () => {
    const c = await bookAndPay();
    await request(app).get(`${api}/consultations/${c.id}`).set(as(other.token)).expect(404);
    await request(app).post(`${api}/consultations/${c.id}/cancel`).set(as(other.token)).send({}).expect(404);
    await request(app).get(`${api}/consultations/${c.id}/prescription.pdf`).set(as(other.token)).expect(404);
    // Another doctor account (not this consultation's doctor) can't see or join it
    const role = (await request(app).get('/api/v1/roles').set(as(admin.token))).body.data.find(
      (r: { name: string }) => r.name === 'Doctor',
    );
    await request(app)
      .post('/api/v1/staff')
      .set(as(admin.token))
      .send({ name: 'Dr. Other', email: 'drother@example.com', password: 'password123', roleId: role.id })
      .expect(201);
    const otherDoctor = await login('drother@example.com');
    await request(app).get(`${api}/consultations/${c.id}`).set(as(otherDoctor.token)).expect(404);
    const list = await request(app).get(`${api}/consultations`).set(as(otherDoctor.token));
    expect(list.status).toBe(403); // not linked to any doctor
    // Staff can see it but never join the call
    await request(app).get(`${api}/consultations/${c.id}`).set(as(desk.token)).expect(200);
    await startIn(c.id, 1);
    await request(app).post(`${api}/consultations/${c.id}/join`).set(as(desk.token)).send({}).expect(403);
    await request(app).post(`${api}/consultations/${c.id}/join`).set(as(admin.token)).send({}).expect(403);
    // Patients can't use staff endpoints
    await request(app).get(`${api}/consultations`).set(as(patient.token)).expect(403);
    await request(app)
      .post(`${api}/consultations/${c.id}/complete`)
      .set(as(patient.token))
      .send({})
      .expect(403);
  });

  it('keeps video consultations out of the clinic front desk flows', async () => {
    const c = await bookAndPay();
    const id = c.appointment.id;
    for (const [path, body] of [[`/api/v1/appointments/${id}/status`, { status: 'checked_in' }]] as const) {
      const res = await request(app).patch(path).set(as(admin.token)).send(body);
      expect(res.status).toBe(400);
    }
    await request(app).post(`/api/v1/appointments/${id}/cancel`).set(as(patient.token)).send({}).expect(400);
    await request(app)
      .post(`/api/v1/appointments/${id}/reschedule`)
      .set(as(patient.token))
      .send({ date: tomorrow, time: '11:00' })
      .expect(400);
    await startIn(c.id, 5);
    await request(app).post(`/api/v1/appointments/${id}/call`).set(as(admin.token)).expect(400);
    const board = await request(app)
      .get(`/api/v1/appointments/queue?doctorId=${doctorId}`)
      .set(as(admin.token))
      .expect(200);
    // The doctor's own day: the same queue, found from their account; nobody else has one
    const myDay = await request(app).get('/api/v1/appointments/my-day').set(as(doctor.token)).expect(200);
    expect(myDay.body.data.doctor).toMatchObject({ id: doctorId, branch: { name: 'Main' } });
    expect(myDay.body.data.board.entries).toEqual(board.body.data.entries);
    const notADoctor = await request(app).get('/api/v1/appointments/my-day').set(as(admin.token)).expect(200);
    expect(notADoctor.body.data).toEqual({ doctor: null, board: null });
    // An administrator picks any doctor's day; a doctor sees only their own
    const picked = await request(app)
      .get(`/api/v1/appointments/my-day?doctorId=${doctorId}`)
      .set(as(admin.token))
      .expect(200);
    expect(picked.body.data).toEqual(myDay.body.data);
    await request(app).get(`/api/v1/bookings/my-day?doctorId=${doctorId}`).set(as(admin.token)).expect(200);
    await request(app)
      .get(`/api/v1/appointments/my-day?doctorId=${doctorId}`)
      .set(as(doctor.token))
      .expect(200);
    const someoneElse = '0123456789abcdef01234567';
    await request(app)
      .get(`/api/v1/appointments/my-day?doctorId=${someoneElse}`)
      .set(as(doctor.token))
      .expect(403);
    await request(app)
      .get(`/api/v1/bookings/my-day?doctorId=${someoneElse}`)
      .set(as(doctor.token))
      .expect(403);
    await request(app)
      .get(`/api/v1/appointments/my-day?doctorId=${someoneElse}`)
      .set(as(admin.token))
      .expect(404);
    await request(app).get('/api/v1/appointments/my-day').set(as(patient.token)).expect(403);
    expect(board.body.data.entries).toHaveLength(0);
    // Not in the patient's clinic visits either: it lives under their video consultations.
    for (const scope of ['upcoming', 'past']) {
      const mine = await request(app)
        .get(`/api/v1/appointments/mine?scope=${scope}`)
        .set(as(patient.token))
        .expect(200);
      expect(mine.body.data.map((a: { id: string }) => a.id)).not.toContain(id);
    }
    const consults = await request(app).get(`${api}/consultations/mine`).set(as(patient.token)).expect(200);
    expect(consults.body.data.map((x: { id: string }) => x.id)).toContain(c.id);
  });

  it('returns the same booking for a retried request, and limits unpaid holds', async () => {
    mockRazorpay();
    const first = await book();
    const retry = await book();
    expect(retry.status).toBe(201);
    expect(retry.body.data.id).toBe(first.body.data.id);
    expect(await ConsultationModel.countDocuments().exec()).toBe(1);
    await book(patient.token, '10:20').then((r) => expect(r.status).toBe(201));
    const third = await book(patient.token, '10:40');
    expect(third.status).toBe(409);
    expect(third.body.error.message).toMatch(/unpaid/);
    // Another patient can't take a held slot
    expect((await book(other.token)).status).toBe(409);
    // Validation: symptoms are needed, the slot must be one the doctor works
    expect((await book(patient.token, '10:20', tomorrow, { symptoms: '' })).status).toBe(422);
    expect((await book(other.token, '15:00')).status).toBe(400);
    expect((await book(other.token, '10:00', daysAhead(-1))).status).toBe(400);
  });

  it('releases an unpaid hold when it runs out, and refuses payment for it', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt: new Date(Date.now() - 1000) }).exec();
    await AppointmentModel.updateOne(
      { _id: c.appointment.id },
      { holdExpiresAt: new Date(Date.now() - 1000) },
    ).exec();

    // The slot is free again for anyone
    const slots = await request(app)
      .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${tomorrow}`)
      .set(as(other.token));
    expect(slots.body.data.slots.find((s: { time: string }) => s.time === '10:00').available).toBe(true);
    // The worker's sweep (or the next read) expires it and tells the patient
    expect(await teleconsultService.sweep()).toEqual({ expire: 1 });
    const expired = await get(c.id);
    expect(expired.status).toBe('expired');
    expect(expired.appointment.status).toBe('cancelled');
    expect(await events(patient.id, 'expired')).toBe(1);
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id });
    expect(checkout.status).toBe(400);
    expect(checkout.body.error.message).toMatch(/released/);
    expect((await book(other.token)).status).toBe(201);
    expect(await teleconsultService.sweep()).toEqual({}); // nothing more to do
  });

  /** Books, then lets the time to pay run out. */
  async function bookAndRunOut(time = '10:00') {
    const c = (await book(patient.token, time)).body.data as Consultation;
    const holdExpiresAt = new Date(Date.now() - 1000);
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt }).exec();
    await AppointmentModel.updateOne({ _id: c.appointment.id }, { holdExpiresAt }).exec();
    await teleconsultService.sweep();
    return c;
  }
  const mine = async (scope: string) =>
    (await request(app).get(`${api}/consultations/mine?scope=${scope}`).set(as(patient.token)).expect(200))
      .body.data as Consultation[];

  it('keeps a draft whose time is up in view until the patient picks another slot', async () => {
    mockRazorpay();
    const held = (await book()).body.data as Consultation & { holdSecondsLeft: number };
    expect(held.holdSecondsLeft).toBeGreaterThan(590);
    expect(held.holdSecondsLeft).toBeLessThanOrEqual(600);
    await ConsultationModel.deleteMany({}).exec();
    await AppointmentModel.deleteMany({}).exec();

    const old = await bookAndRunOut();
    await ConsultationModel.updateOne(
      { _id: old.id },
      {
        attachments: [
          { fileName: 'old.pdf', mimeType: 'application/pdf', size: 9, storageKey: 'k', provider: 'local' },
        ],
      },
    ).exec();
    expect((await mine('upcoming')).map((c) => [c.id, c.status])).toEqual([[old.id, 'expired']]);
    expect(await mine('past')).toEqual([]);

    // Nobody else's draft can be replaced (or its documents taken)
    const stranger = await book(other.token, '11:00', tomorrow, { replacesId: old.id });
    expect(stranger.body.data.attachments).toEqual([]);

    const next = await book(patient.token, '10:20', tomorrow, { replacesId: old.id });
    expect(next.status).toBe(201);
    expect(next.body.data.attachments).toMatchObject([{ fileName: 'old.pdf' }]);
    expect((await mine('upcoming')).map((c) => c.id)).toEqual([next.body.data.id]);
    expect(await mine('past')).toEqual([]);
  });

  it('discards a draft whose time is up, and refunds a payment that still comes in for it', async () => {
    mockRazorpay();
    const open = (await book(patient.token, '10:40')).body.data as Consultation;
    const discard = (id: string, token = patient.token) =>
      request(app).post(`${api}/consultations/${id}/discard`).set(as(token));
    await discard(open.id).expect(400); // still time to pay

    const c = (await book()).body.data as Consultation;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    const holdExpiresAt = new Date(Date.now() - 1000);
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt }).exec();
    await AppointmentModel.updateOne({ _id: c.appointment.id }, { holdExpiresAt }).exec();
    await discard(c.id, other.token).expect(404);
    await discard(c.id).expect(200);
    await discard(c.id).expect(200); // repeating is fine
    expect((await mine('upcoming')).map((x) => x.id)).toEqual([open.id]);

    const orderId = checkout.body.data.razorpayOrderId;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_late',
        razorpaySignature: signature(orderId, 'pay_late'),
      })
      .expect(200);
    expect(await get(c.id)).toMatchObject({ status: 'expired', paymentState: 'refunded' });
    // Money moved, so the patient can find it in their history
    expect((await mine('past')).map((x) => x.id)).toEqual([c.id]);
  });

  it('needs 30 minutes of notice for an online slot, and never holds it past its start', async () => {
    const input = { patientId: patient.id, doctorId, date: tomorrow, time: '10:00' };
    const start = new Date(`${tomorrow}T10:00:00+05:30`).getTime();
    const rules = { holdMinutes: 60, noticeMinutes: 30 };
    await expect(appointmentService.bookVideo(input, rules, new Date(start - 29 * MIN))).rejects.toThrow(
      /30 minutes/,
    );
    const ok = await appointmentService.bookVideo(input, rules, new Date(start - 30 * MIN));
    expect(ok.holdExpiresAt?.getTime()).toBe(start);
  });

  it('applies the notice from the settings to booking, moving and the slot list, but not to staff', async () => {
    const c = await bookAndPay('10:00', daysAhead(5));
    const settings = await request(app)
      .patch(`${api}/settings`)
      .set(as(admin.token))
      .send({ minNoticeMinutes: 2880 })
      .expect(200);
    expect(settings.body.data.minNoticeMinutes).toBe(2880);

    const soon = await book(patient.token, '11:00'); // tomorrow: less than two days away
    expect(soon.status).toBe(400);
    expect(soon.body.error.message).toMatch(/notice/);
    const open = async (extra: string) =>
      (
        await request(app)
          .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${tomorrow}${extra}`)
          .set(as(patient.token))
          .expect(200)
      ).body.data.slots.filter((s: { available: boolean }) => s.available).length;
    expect(await open('&noticeMinutes=2880')).toBe(0);
    expect(await open('')).toBeGreaterThan(0); // hospital visits are not affected

    const move = (token: string) =>
      request(app)
        .post(`${api}/consultations/${c.id}/reschedule`)
        .set(as(token))
        .send({ date: tomorrow, time: '11:00' });
    await move(patient.token).expect(400);
    await move(admin.token).expect(200);
  });

  it('revives a booking paid just after its hold ran out, when the slot is still free', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt: new Date(Date.now() - 1000) }).exec();
    await AppointmentModel.updateOne(
      { _id: c.appointment.id },
      { holdExpiresAt: new Date(Date.now() - 1000) },
    ).exec();
    await teleconsultService.sweep();
    expect((await get(c.id)).status).toBe('expired');

    const orderId = checkout.body.data.razorpayOrderId;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_late',
        razorpaySignature: signature(orderId, 'pay_late'),
      })
      .expect(200);
    const revived = await get(c.id);
    expect(revived.status).toBe('scheduled');
    expect(revived.appointment).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(await events(patient.id, 'confirmed')).toBe(1);
  });

  it('refunds a payment that arrives after the slot went to someone else', async () => {
    const spy = mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt: new Date(Date.now() - 1000) }).exec();
    await AppointmentModel.updateOne(
      { _id: c.appointment.id },
      { holdExpiresAt: new Date(Date.now() - 1000) },
    ).exec();
    expect((await book(other.token)).status).toBe(201); // takes the released slot

    const orderId = checkout.body.data.razorpayOrderId;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_late',
        razorpaySignature: signature(orderId, 'pay_late'),
      })
      .expect(200);
    const lost = await get(c.id);
    expect(lost.status).toBe('expired');
    expect(lost.refund).toMatchObject({
      amount: 800,
      percent: 100,
      status: 'processed',
      provider: 'razorpay',
    });
    expect(lost.appointment.paymentStatus).toBe('refunded');
    expect(refundCalls(spy)).toHaveLength(1);
    expect(await events(patient.id, 'late_payment_refunded')).toBe(1);
    expect(await events(patient.id, 'confirmed')).toBe(0);
  });

  it('keeps the hold after a failed payment so the patient can try again', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    const body = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail', order_id: checkout.body.data.razorpayOrderId } } },
    });
    await request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex'))
      .send(body)
      .expect(200);
    expect((await PaymentModel.findById(checkout.body.data.paymentId).lean().exec())!.status).toBe('failed');
    expect((await get(c.id)).status).toBe('awaiting_payment');
    expect((await pay(await get(c.id))).status).toBe(200);
    expect((await get(c.id)).status).toBe('scheduled');
  });

  // --- Payment edge cases -------------------------------------------------------------------

  async function checkoutOrder(c: Consultation) {
    const res = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id })
      .expect(201);
    return res.body.data.razorpayOrderId as string;
  }

  function webhook(event: string, orderId: string, paymentId = 'pay_hook') {
    const body = JSON.stringify({
      event,
      payload: { payment: { entity: { id: paymentId, order_id: orderId } } },
    });
    return request(app)
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex'))
      .send(body);
  }

  async function runOutHold(c: Consultation) {
    const holdExpiresAt = new Date(Date.now() - 1000);
    await ConsultationModel.updateOne({ _id: c.id }, { holdExpiresAt }).exec();
    await AppointmentModel.updateOne({ _id: c.appointment.id }, { holdExpiresAt }).exec();
  }

  const eventTypes = (c: Consultation) => (c.events as { type: string }[]).map((e) => e.type);

  it('holds for 10 minutes and shows patient and doctor the same state until the payment is verified', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const left = new Date(c.holdExpiresAt as string).getTime() - Date.now();
    expect(left).toBeGreaterThan(9 * MIN);
    expect(left).toBeLessThanOrEqual(10 * MIN);
    const orderId = await checkoutOrder(c);
    for (const token of [patient.token, doctor.token]) {
      const seen = await get(c.id, token);
      expect(seen).toMatchObject({ status: 'awaiting_payment', paymentState: 'pending' });
      expect(eventTypes(seen)).toEqual(['payment_pending']); // never "booked" before the payment
    }
    await webhook('payment.captured', orderId).then((r) => expect(r.status).toBe(200));
    for (const token of [patient.token, doctor.token]) {
      const seen = await get(c.id, token);
      expect(seen).toMatchObject({ status: 'scheduled', paymentState: 'paid' });
      expect(eventTypes(seen)).toEqual(['payment_pending', 'confirmed']);
    }
  });

  it('shows a failed payment to both sides, and still accepts a later success on the same order', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const orderId = await checkoutOrder(c);
    await webhook('payment.failed', orderId, 'pay_1').expect(200);
    await webhook('payment.failed', orderId, 'pay_1').expect(200); // repeated
    for (const token of [patient.token, doctor.token]) {
      const seen = await get(c.id, token);
      expect(seen).toMatchObject({ status: 'awaiting_payment', paymentState: 'failed' });
      expect(eventTypes(seen)).toEqual(['payment_pending', 'payment_failed']);
    }
    await webhook('payment.captured', orderId, 'pay_2').expect(200);
    await webhook('payment.failed', orderId, 'pay_1').expect(200); // arrives late: ignored
    expect(await get(c.id)).toMatchObject({ status: 'scheduled', paymentState: 'paid' });
  });

  it('releases the slot after a failed payment, and both sides see Payment failed', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    await webhook('payment.failed', await checkoutOrder(c)).expect(200);
    await runOutHold(c);
    // The doctor's list is right without the worker, including its status filter.
    const waiting = await request(app)
      .get(`${api}/consultations?status=awaiting_payment`)
      .set(as(doctor.token))
      .expect(200);
    expect(waiting.body.data).toHaveLength(0);
    for (const token of [patient.token, doctor.token])
      expect(await get(c.id, token)).toMatchObject({ status: 'expired', paymentState: 'failed' });
    expect((await book(other.token)).status).toBe(201);
  });

  it('confirms once when verify and repeated webhooks arrive together', async () => {
    const spy = mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const orderId = await checkoutOrder(c);
    const verify = () =>
      request(app)
        .post('/api/v1/payments/verify')
        .set(as(patient.token))
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: 'pay_hook',
          razorpaySignature: signature(orderId, 'pay_hook'),
        });
    const results = await Promise.all([
      verify(),
      webhook('payment.captured', orderId),
      webhook('order.paid', orderId),
      webhook('payment.captured', orderId),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    await webhook('payment.captured', orderId).expect(200);
    const seen = await get(c.id, doctor.token);
    expect(seen.status).toBe('scheduled');
    expect(eventTypes(seen)).toEqual(['payment_pending', 'confirmed']);
    expect(await events(patient.id, 'confirmed')).toBe(1);
    expect(await PaymentModel.countDocuments({ status: 'paid' }).exec()).toBe(1);
    expect(refundCalls(spy)).toHaveLength(0);
  });

  it('refunds a late payment once, however often the webhook repeats', async () => {
    const spy = mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const orderId = await checkoutOrder(c);
    await runOutHold(c);
    expect((await book(other.token)).status).toBe(201);
    await Promise.all([webhook('payment.captured', orderId), webhook('order.paid', orderId)]);
    await webhook('payment.captured', orderId).expect(200);
    expect(refundCalls(spy)).toHaveLength(1);
    expect(await events(patient.id, 'late_payment_refunded')).toBe(1);
    expect(await get(c.id)).toMatchObject({ status: 'expired', paymentState: 'refunded' });
    expect(await AppointmentModel.countDocuments({ holdsSlot: true }).exec()).toBe(1);
  });

  it('refunds a payment that arrives after the consultation time has passed', async () => {
    const spy = mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const orderId = await checkoutOrder(c);
    await startIn(c.id, -60);
    await runOutHold(c);
    await webhook('payment.captured', orderId).expect(200);
    expect(refundCalls(spy)).toHaveLength(1);
    expect(await get(c.id)).toMatchObject({ status: 'expired', paymentState: 'refunded' });
  });

  it('finishes a confirmation that was cut short when the webhook is repeated', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const orderId = await checkoutOrder(c);
    await webhook('payment.captured', orderId).expect(200);
    // As if the server had stopped after the appointment was saved but before the consultation was.
    await ConsultationModel.updateOne(
      { _id: c.id },
      { $set: { status: 'awaiting_payment' }, $pull: { events: { type: 'confirmed' } } },
    ).exec();
    await webhook('payment.captured', orderId).expect(200);
    expect(await get(c.id)).toMatchObject({ status: 'scheduled', paymentState: 'paid' });
  });

  it('does not refund again when a webhook repeats after the patient cancelled', async () => {
    const spy = mockRazorpay();
    const c = (await book()).body.data as Consultation; // tomorrow
    const orderId = await checkoutOrder(c);
    await webhook('payment.captured', orderId).expect(200);
    await startIn(c.id, 120); // late cancellation: 50%
    await request(app)
      .post(`${api}/consultations/${c.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    await webhook('payment.captured', orderId).expect(200);
    const seen = await get(c.id);
    expect(seen).toMatchObject({ status: 'cancelled', refund: { percent: 50 } });
    expect(eventTypes(seen)).not.toContain('late_payment_refunded');
    expect(refundCalls(spy)).toHaveLength(1);
  });

  it('gives a slot to only one of several patients booking it at once', async () => {
    mockRazorpay();
    const results = await Promise.all([
      book(patient.token),
      book(other.token),
      book(patient.token),
      book(other.token),
    ]);
    expect(results.filter((r) => r.status === 201).length).toBeGreaterThanOrEqual(1);
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(await AppointmentModel.countDocuments({ holdsSlot: true }).exec()).toBe(1);
    expect(await ConsultationModel.countDocuments().exec()).toBe(1);
  });

  it('lets a clinic visit take a slot whose video hold ran out, and takes no counter payment for a hold', async () => {
    mockRazorpay();
    const c = (await book()).body.data as Consultation;
    const counter = await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin.token))
      .send({ purpose: 'appointment', referenceId: c.appointment.id, method: 'cash' });
    expect(counter.status).toBe(400);
    await runOutHold(c);
    const visit = await request(app)
      .post('/api/v1/appointments')
      .set(as(other.token))
      .send({ doctorId, date: tomorrow, time: '10:00' });
    expect(visit.status).toBe(201);
  });

  it('refunds cancellations by the hospital policy', async () => {
    const spy = mockRazorpay();
    // More than 24 hours ahead: full refund
    const early = await bookAndPay('10:00', daysAhead(3));
    expect(early).toMatchObject({ canCancel: true, cancelRefundPercent: 100, cancelRefundAmount: 800 });
    const cancelled = await request(app)
      .post(`${api}/consultations/${early.id}/cancel`)
      .set(as(patient.token))
      .send({ reason: 'Feeling better' })
      .expect(200);
    expect(cancelled.body.data).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'patient',
      cancelReason: 'Feeling better',
    });
    expect(cancelled.body.data.refund).toMatchObject({ amount: 800, status: 'processed' });
    expect(cancelled.body.data.appointment).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
    expect(await events(patient.id, 'cancelled')).toBe(1);
    await request(app)
      .post(`${api}/consultations/${early.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(400);
    // The patient can't pick their own refund
    const late = await bookAndPay('11:00');
    await startIn(late.id, 120);
    await request(app)
      .post(`${api}/consultations/${late.id}/cancel`)
      .set(as(patient.token))
      .send({ refundPercent: 100 })
      .expect(400);
    // Within 24 hours: half
    const half = await request(app)
      .post(`${api}/consultations/${late.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(half.body.data.refund).toMatchObject({ amount: 400, percent: 50, status: 'processed' });
    expect(half.body.data.appointment.paymentStatus).toBe('paid');
    expect(refundCalls(spy)).toHaveLength(2);
    // Once started: no cancellation by the patient
    const started = await bookAndPay('09:00');
    await startIn(started.id, -1);
    const refused = await request(app)
      .post(`${api}/consultations/${started.id}/cancel`)
      .set(as(patient.token))
      .send({});
    expect(refused.status).toBe(400);
    // An unpaid hold: cancelled without a refund, and the slot is free again
    const hold = (await book(patient.token, '11:40')).body.data as Consultation;
    const dropped = await request(app)
      .post(`${api}/consultations/${hold.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(dropped.body.data).not.toHaveProperty('refund');
    expect((await book(other.token, '11:40')).status).toBe(201);
  });

  it('records a refund that fails at the gateway, and lets staff retry it', async () => {
    mockRazorpay();
    const c = await bookAndPay('10:00', daysAhead(3));
    vi.restoreAllMocks();
    mockRazorpay({ refundFails: true });
    const cancelled = await request(app)
      .post(`${api}/consultations/${c.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(cancelled.body.data.refund).toMatchObject({ amount: 800, status: 'failed' });
    expect(cancelled.body.data.refund).not.toHaveProperty('error'); // gateway errors are for staff
    const failed = await request(app)
      .get(`${api}/consultations?refund=failed`)
      .set(as(desk.token))
      .expect(200);
    expect(failed.body.data.map((x: Consultation) => x.id)).toEqual([c.id]);
    expect(failed.body.data[0].refund.error).toBeTruthy();
    await request(app).post(`${api}/consultations/${c.id}/refund/retry`).set(as(doctor.token)).expect(403);

    vi.restoreAllMocks();
    mockRazorpay();
    const retried = await request(app)
      .post(`${api}/consultations/${c.id}/refund/retry`)
      .set(as(desk.token))
      .expect(200);
    expect(retried.body.data.refund).toMatchObject({ status: 'processed' });
    await request(app).post(`${api}/consultations/${c.id}/refund/retry`).set(as(desk.token)).expect(400);
  });

  it('handles a doctor who never joins: free reschedule or full refund', async () => {
    const spy = mockRazorpay();
    const c = await bookAndPay();
    await startIn(c.id, -16); // started 16 minutes ago
    await ConsultationModel.updateOne(
      { _id: c.id },
      { $set: { startsAt: new Date(Date.now() - 16 * MIN) } },
    ).exec();
    await request(app).post(`${api}/consultations/${c.id}/join`).set(as(patient.token)).send({}).expect(200);
    // The patient arrived just now: the doctor still gets the grace period from their arrival
    expect(await teleconsultService.sweep()).toEqual({});
    await ConsultationModel.updateOne(
      { _id: c.id },
      { patientJoinedAt: new Date(Date.now() - 16 * MIN) },
    ).exec();
    expect(await teleconsultService.sweep()).toEqual({ doctor_unavailable: 1 });
    const unavailable = await get(c.id);
    expect(unavailable).toMatchObject({
      status: 'doctor_unavailable',
      canJoin: false,
      canReschedule: true,
      freeReschedule: true,
      canCancel: true,
      cancelRefundPercent: 100,
    });
    expect(await events(patient.id, 'doctor_unavailable')).toBe(1);

    // Rescheduling is free: it doesn't count toward the patient's limit
    const moved = await request(app)
      .post(`${api}/consultations/${c.id}/reschedule`)
      .set(as(patient.token))
      .send({ date: daysAhead(2), time: '09:20' })
      .expect(200);
    expect(moved.body.data).toMatchObject({ status: 'scheduled', freeReschedule: false });
    expect(moved.body.data.appointment).toMatchObject({
      status: 'booked',
      rescheduleCount: 0,
      date: daysAhead(2),
      time: '09:20',
    });
    expect(moved.body.data).not.toHaveProperty('patientJoinedAt');
    expect(await events(doctor.id, 'rescheduled')).toBe(1);
    expect(refundCalls(spy)).toHaveLength(0);
  });

  it('lets the doctor (or staff) mark themselves unavailable, and a late doctor still take the call', async () => {
    mockRazorpay();
    const c = await bookAndPay();
    await request(app)
      .post(`${api}/consultations/${c.id}/doctor-unavailable`)
      .set(as(patient.token))
      .send({ reason: 'x x x' })
      .expect(403);
    const marked = await request(app)
      .post(`${api}/consultations/${c.id}/doctor-unavailable`)
      .set(as(doctor.token))
      .send({ reason: 'Emergency surgery' })
      .expect(200);
    expect(marked.body.data).toMatchObject({
      status: 'doctor_unavailable',
      unavailableReason: 'Emergency surgery',
    });
    // Cancelling now refunds in full, even close to the time
    await startIn(c.id, 5);
    const view = await get(c.id);
    expect(view).toMatchObject({ cancelRefundPercent: 100, canJoin: false });

    // Another consultation: the patient waits, is told the doctor didn't come, the doctor then arrives
    const second = await bookAndPay('11:00');
    await startIn(second.id, 0);
    await request(app)
      .post(`${api}/consultations/${second.id}/join`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    await ConsultationModel.updateOne(
      { _id: second.id },
      { status: 'doctor_unavailable', unavailableReason: 'The doctor did not join', freeReschedule: true },
    ).exec();
    const late = await request(app)
      .post(`${api}/consultations/${second.id}/join`)
      .set(as(doctor.token))
      .send({})
      .expect(200);
    expect(late.body.data.status).toBe('in_progress');
    const after = await get(second.id);
    expect(after).toMatchObject({ freeReschedule: false });
    expect(after).not.toHaveProperty('unavailableReason');
  });

  it('closes a consultation the patient missed, and follows the missed-refund policy', async () => {
    const spy = mockRazorpay();
    const c = await bookAndPay();
    await startIn(c.id, -40); // ended 20 minutes ago, past the 15-minute grace
    expect(await teleconsultService.sweep()).toEqual({ missed: 1 });
    const missed = await get(c.id);
    expect(missed.status).toBe('missed');
    expect(missed.appointment.status).toBe('no_show');
    expect(missed).not.toHaveProperty('refund');
    expect(await events(patient.id, 'missed')).toBe(1);
    expect(await events(doctor.id, 'missed')).toBe(1);
    // It can be moved (counts toward the limit)
    const moved = await request(app)
      .post(`${api}/consultations/${c.id}/reschedule`)
      .set(as(patient.token))
      .send({ date: daysAhead(2), time: '10:00' })
      .expect(200);
    expect(moved.body.data.appointment).toMatchObject({ status: 'booked', rescheduleCount: 1 });

    // With a missed refund in the policy: refunded, and then it can't be moved for free
    await request(app)
      .patch(`${api}/settings`)
      .set(as(admin.token))
      .send({ missedRefundPercent: 50 })
      .expect(200);
    const second = await bookAndPay('11:00');
    await startIn(second.id, -40);
    await teleconsultService.sweep();
    const refunded = await get(second.id);
    expect(refunded.refund).toMatchObject({ amount: 400, percent: 50, status: 'processed' });
    expect(refunded.canReschedule).toBe(false);
    expect(refundCalls(spy)).toHaveLength(1);
  });

  it('sends one reminder before the consultation', async () => {
    mockRazorpay();
    const c = await bookAndPay();
    await startIn(c.id, 25);
    expect(await teleconsultService.sweep()).toEqual({ remind: 1 });
    expect(await teleconsultService.sweep()).toEqual({});
    expect(await events(patient.id, 'reminder')).toBe(1);
    expect(await events(doctor.id, 'reminder')).toBe(1);
  });

  it('survives a dropped connection: the other side sees it and the call can be rejoined', async () => {
    mockRazorpay();
    const c = await bookAndPay();
    await startIn(c.id, 0);
    await request(app).post(`${api}/consultations/${c.id}/join`).set(as(patient.token)).send({}).expect(200);
    const d = await request(app)
      .post(`${api}/consultations/${c.id}/join`)
      .set(as(doctor.token))
      .send({})
      .expect(200);
    let seq = d.body.data.lastSeq as number;

    // The patient leaves (or the app closes): the doctor is told and sees them offline
    await request(app).post(`${api}/consultations/${c.id}/leave`).set(as(patient.token)).expect(200);
    let poll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(doctor.token))
      .send({ after: seq })
      .expect(200);
    expect(poll.body.data).toMatchObject({ status: 'in_progress', peerOnline: false });
    expect(poll.body.data.signals.map((s: { type: string }) => s.type)).toEqual(['hangup']);
    seq = poll.body.data.lastSeq;
    // A silent drop (no "leave"): the heartbeat goes stale
    await ConsultationModel.updateOne(
      { _id: c.id },
      { patientLastSeenAt: new Date(Date.now() - 60_000) },
    ).exec();
    poll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(doctor.token))
      .send({ after: seq })
      .expect(200);
    expect(poll.body.data.peerOnline).toBe(false);

    // The patient rejoins: the doctor gets "ready" (to send a new offer); the call goes on
    const rejoin = await request(app)
      .post(`${api}/consultations/${c.id}/join`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(rejoin.body.data).toMatchObject({ status: 'in_progress', peerOnline: true });
    poll = await request(app)
      .post(`${api}/consultations/${c.id}/poll`)
      .set(as(doctor.token))
      .send({ after: seq })
      .expect(200);
    expect(poll.body.data).toMatchObject({ peerOnline: true });
    expect(poll.body.data.signals.map((s: { type: string }) => s.type)).toEqual(['ready']);
    // Polling without having joined is refused
    const fresh = await bookAndPay('11:00');
    await request(app)
      .post(`${api}/consultations/${fresh.id}/poll`)
      .set(as(patient.token))
      .send({ after: 0 })
      .expect(400);
  });

  it('lets joins that race each other all succeed (double click, both sides at once)', async () => {
    mockRazorpay();
    const c = await bookAndPay();
    await startIn(c.id, 0);
    const join = (token: string) =>
      request(app).post(`${api}/consultations/${c.id}/join`).set(as(token)).send({});
    const results = await Promise.all([
      join(patient.token),
      join(patient.token),
      join(doctor.token),
      join(doctor.token),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const after = await request(app).get(`${api}/consultations/${c.id}`).set(as(admin.token)).expect(200);
    expect(after.body.data.status).toBe('in_progress');
  });

  it('limits patient reschedules, but not staff ones', async () => {
    mockRazorpay();
    const c = await bookAndPay('09:00', daysAhead(2));
    for (const time of ['09:20', '09:40']) {
      await request(app)
        .post(`${api}/consultations/${c.id}/reschedule`)
        .set(as(patient.token))
        .send({ date: daysAhead(2), time })
        .expect(200);
    }
    const third = await request(app)
      .post(`${api}/consultations/${c.id}/reschedule`)
      .set(as(patient.token))
      .send({ date: daysAhead(2), time: '10:00' });
    expect(third.status).toBe(400);
    expect((await get(c.id)).canReschedule).toBe(false);
    await request(app)
      .post(`${api}/consultations/${c.id}/reschedule`)
      .set(as(desk.token))
      .send({ date: daysAhead(2), time: '10:00' })
      .expect(200);
    // A taken slot is refused
    await bookAndPay('10:20', daysAhead(2));
    await request(app)
      .post(`${api}/consultations/${c.id}/reschedule`)
      .set(as(desk.token))
      .send({ date: daysAhead(2), time: '10:20' })
      .expect(409);
    // Staff cancellation with a chosen share
    const cancelled = await request(app)
      .post(`${api}/consultations/${c.id}/cancel`)
      .set(as(desk.token))
      .send({ reason: 'Hospital closed', refundPercent: 100 })
      .expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', cancelledBy: 'staff' });
    expect(cancelled.body.data.refund.amount).toBe(800);
  });

  it('limits uploads to five documents', async () => {
    mockRazorpay();
    const c = await bookAndPay();
    for (let i = 0; i < 5; i++)
      await request(app)
        .post(`${api}/consultations/${c.id}/attachments`)
        .set(as(patient.token))
        .attach('file', PDF, `r${i}.pdf`)
        .expect(201);
    const sixth = await request(app)
      .post(`${api}/consultations/${c.id}/attachments`)
      .set(as(patient.token))
      .attach('file', PDF, 'r6.pdf');
    expect(sixth.status).toBe(400);
    const { attachments } = await get(c.id);
    const removed = await request(app)
      .delete(`${api}/consultations/${c.id}/attachments/${(attachments as { id: string }[])[0]!.id}`)
      .set(as(patient.token))
      .expect(200);
    expect(removed.body.data.attachments).toHaveLength(4);
    await request(app).post(`${api}/consultations/${c.id}/attachments`).set(as(patient.token)).expect(400); // no file
  });

  it('shows and edits the policies; can be switched off', async () => {
    const settings = await request(app).get(`${api}/settings`).set(as(patient.token)).expect(200);
    expect(settings.body.data).toMatchObject({
      enabled: true,
      paymentHoldMinutes: 10,
      fullRefundHoursBefore: 24,
      maxPatientReschedules: 2,
    });
    await request(app).patch(`${api}/settings`).set(as(patient.token)).send({ enabled: false }).expect(403);
    await request(app)
      .patch(`${api}/settings`)
      .set(as(admin.token))
      .send({ lateCancelRefundPercent: 101 })
      .expect(422);
    await request(app).patch(`${api}/settings`).set(as(admin.token)).send({}).expect(422);
    await request(app).patch(`${api}/settings`).set(as(admin.token)).send({ enabled: false }).expect(200);
    const off = await book();
    expect(off.status).toBe(400);
    expect(off.body.error.message).toMatch(/not available/);
  });

  it('tells a doctor account which doctor it is', async () => {
    const me = await request(app).get(`${api}/me/doctor`).set(as(doctor.token)).expect(200);
    expect(me.body.data.doctor).toMatchObject({ id: doctorId, name: 'Dr. Meera Iyer' });
    const notLinked = await request(app).get(`${api}/me/doctor`).set(as(desk.token)).expect(200);
    expect(notLinked.body.data.doctor).toBeNull();
  });

  it("shows the doctor the patient's earlier consultations, never the patient", async () => {
    const earlier = await bookAndPay('10:00', daysAhead(1));
    vi.restoreAllMocks();
    const later = await bookAndPay('10:00', daysAhead(2));

    const history = await request(app)
      .get(`${api}/consultations/${later.id}/history`)
      .set(as(doctor.token))
      .expect(200);
    expect(history.body).toEqual({
      success: true,
      data: {
        items: [
          expect.objectContaining({
            consultationId: earlier.id,
            date: daysAhead(1),
            doctor: expect.objectContaining({ id: doctorId }),
            status: 'scheduled',
            symptoms: 'Fever and sore throat for 3 days',
          }),
        ],
      },
    });
    // Nothing came before the first one.
    const first = await request(app)
      .get(`${api}/consultations/${earlier.id}/history`)
      .set(as(doctor.token))
      .expect(200);
    expect(first.body.data).toEqual({ items: [] });

    await request(app).get(`${api}/consultations/${later.id}/history`).set(as(patient.token)).expect(403);
    await request(app)
      .get(`${api}/consultations/000000000000000000000000/history`)
      .set(as(doctor.token))
      .expect(404);
  });

  it('lets staff confirm a refund handed back outside the gateway', async () => {
    const c = await bookAndPay('10:00', daysAhead(3));
    // Paid at the counter rather than online: the hospital hands the money back itself.
    await PaymentModel.updateOne(
      { _id: payment!.id },
      { $set: { method: 'cash' }, $unset: { razorpayPaymentId: 1 } },
    );

    // Nothing to confirm yet.
    await request(app).post(`${api}/consultations/${c.id}/refund/confirm`).set(as(admin.token)).expect(400);
    const cancelled = await request(app)
      .post(`${api}/consultations/${c.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(cancelled.body.data.refund).toMatchObject({ amount: 800, status: 'manual' });
    const waiting = await request(app)
      .get(`${api}/consultations?refund=manual`)
      .set(as(admin.token))
      .expect(200);
    expect(waiting.body.data.map((x: Consultation) => x.id)).toEqual([c.id]);

    await request(app).post(`${api}/consultations/${c.id}/refund/confirm`).set(as(doctor.token)).expect(403);
    await request(app).post(`${api}/consultations/${c.id}/refund/confirm`).set(as(patient.token)).expect(403);
    const confirmed = await request(app)
      .post(`${api}/consultations/${c.id}/refund/confirm`)
      .set(as(admin.token))
      .expect(200);
    expect(confirmed.body.data).toMatchObject({
      id: c.id,
      status: 'cancelled',
      refund: { amount: 800, status: 'processed' },
    });
    expect(confirmed.body.data.refund.processedAt).toEqual(expect.any(String));
    // Once only.
    await request(app).post(`${api}/consultations/${c.id}/refund/confirm`).set(as(admin.token)).expect(400);
    expect(
      (await request(app).get(`${api}/consultations?refund=manual`).set(as(admin.token))).body.data,
    ).toEqual([]);
  });
});
