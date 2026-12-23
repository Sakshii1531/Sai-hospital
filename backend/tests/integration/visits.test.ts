import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';
import { payInApp } from '../helpers/pay.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
type Who = { token: string; id: string };

const prescription = {
  diagnosis: 'Viral fever',
  medicines: [{ name: 'Paracetamol 650', dosage: '1 tablet', frequency: 'Twice a day', duration: '3 days' }],
  followUpDate: addHospitalDays(hospitalToday(), 7),
};

describe('finishing a hospital visit', () => {
  let admin: Who;
  let patient: Who;
  let other: Who;
  let doctor: Who;
  let otherDoctor: Who;
  let visitId: string;
  let doctorId: string;
  let branchId: string;

  const login = async (email: string): Promise<Who> => {
    const res = await signIn(app, email);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const account = async (role: 'admin' | 'patient', email: string, name: string) => {
    await UserModel.create({ name, email, role, passwordHash: await hashPassword('password123') });
    return login(email);
  };
  const post = (who: Who, path: string, body: object = {}) =>
    request(app).post(`/api/v1${path}`).set(as(who.token)).send(body);
  const visit = async (who: Who, status = 200) =>
    (await request(app).get(`/api/v1/visits/${visitId}`).set(as(who.token)).expect(status)).body.data;
  const messages = () =>
    InboxModel.find({ userId: patient.id, event: /^visit\./ })
      .sort({ createdAt: 1 })
      .lean();

  beforeEach(async () => {
    admin = await account('admin', 'root@example.com', 'Root Admin');
    patient = await account('patient', 'asha@example.com', 'Asha Rao');
    other = await account('patient', 'other@example.com', 'Other Patient');
    const make = async (path: string, body: object) =>
      (await post(admin, path, body).expect(201)).body.data.id as string;
    branchId = await make('/branches', {
      name: 'Main',
      code: 'MAIN',
      address: '12 MG Road',
      city: 'Pune',
      phone: '+91 20 1234 5678',
    });
    const departmentId = await make('/departments', { name: 'General Medicine' });
    // A role that may not manage appointments: a doctor can still finish their own visits.
    const roleId = await make('/roles', { name: 'Doctor', permissions: ['teleconsult.conduct'] });
    const makeDoctor = async (name: string, email: string) => {
      const userId = await make('/staff', { name, email, password: 'password123', roleId });
      const id = await make('/doctors', {
        name,
        branchId,
        departmentId,
        qualification: 'MBBS',
        experienceYears: 5,
        consultationFee: 500,
        slotMinutes: 20,
        schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
        userId,
      });
      return { id, who: await login(email) };
    };
    const mine = await makeDoctor('Dr. Meera Iyer', 'meera@example.com');
    doctor = mine.who;
    doctorId = mine.id;
    otherDoctor = (await makeDoctor('Dr. Ravi Shah', 'ravi@example.com')).who;

    visitId = (
      await post(patient, '/appointments', {
        doctorId: mine.id,
        date: addHospitalDays(hospitalToday(), 1),
        time: '09:00',
      }).expect(201)
    ).body.data.id;
    await payInApp(app, patient.token, 'appointment', visitId); // booked in the app, so paid online
    const startsAt = new Date(Date.now() - 10 * 60_000);
    await AppointmentModel.updateOne(
      { _id: visitId },
      { date: hospitalToday(), startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
  });

  const checkIn = () => post(admin, `/appointments/${visitId}/call`).expect(200);

  it('saves the prescription and notes, completes the visit and tells the patient once', async () => {
    await post(doctor, `/visits/${visitId}/finish`, { prescription }).expect(400); // not checked in yet
    await checkIn();
    await post(otherDoctor, `/visits/${visitId}/finish`, { prescription }).expect(404);
    await post(admin, `/visits/${visitId}/finish`, { prescription }).expect(403);
    await post(doctor, `/visits/${visitId}/finish`, { prescription: { diagnosis: '' } }).expect(422);
    await post(doctor, `/visits/${visitId}/finish`, {
      prescription: { ...prescription, followUpDate: addHospitalDays(hospitalToday(), -1) },
    }).expect(400);

    const done = await post(doctor, `/visits/${visitId}/finish`, {
      prescription,
      notes: 'Anxious about work',
    }).expect(200);
    expect(done.body.data).toMatchObject({
      appointment: { status: 'completed', hasPrescription: true, followUpDate: prescription.followUpDate },
      prescription: {
        diagnosis: 'Viral fever',
        patientName: 'Asha Rao',
        version: 1,
        doctor: { name: 'Dr. Meera Iyer' },
      },
      doctorNotes: 'Anxious about work',
      canEdit: true,
    });
    await post(doctor, `/visits/${visitId}/finish`).expect(400); // already done

    const sent = await messages();
    expect(sent.map((m) => m.event)).toEqual(['visit.completed']);
    expect(sent[0]!.link).toBe(`/my-appointments/${visitId}`);
    expect(sent[0]!.body).toMatch(/prescription is ready.*follow-up is advised/);
    expect(sent[0]!.body).not.toMatch(/still to be paid/); // paid online when booked
  });

  it('shows each person only what is theirs to see', async () => {
    await checkIn();
    // Written during the visit: a draft, not yet the patient's
    await request(app)
      .patch(`/api/v1/visits/${visitId}`)
      .set(as(doctor.token))
      .send({ prescription })
      .expect(200);
    expect((await visit(patient)).prescription).toBeNull();
    expect(await messages()).toHaveLength(0);
    await post(doctor, `/visits/${visitId}/finish`, { notes: 'Private remark' }).expect(200);

    const forPatient = await visit(patient);
    expect(forPatient).toMatchObject({ prescription: { diagnosis: 'Viral fever' }, canEdit: false });
    const forStaff = await visit(admin);
    expect(forStaff).toMatchObject({ prescription: { diagnosis: 'Viral fever' }, canEdit: false });
    expect(JSON.stringify([forPatient, forStaff])).not.toContain('Private remark');
    // ...nor through the ordinary lists
    const mine = await request(app)
      .get('/api/v1/appointments/mine?scope=past')
      .set(as(patient.token))
      .expect(200);
    expect(mine.body.data[0]).toMatchObject({ id: visitId, hasPrescription: true });
    expect(JSON.stringify(mine.body)).not.toContain('Private remark');

    await visit(other, 404);
    await visit(otherDoctor, 404);
    await request(app).get(`/api/v1/visits/${visitId}`).expect(401);
    const pdf = (who: Who) =>
      request(app).get(`/api/v1/visits/${visitId}/prescription.pdf`).set(as(who.token));
    const file = await pdf(patient).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    await pdf(other).expect(404);
  });

  it('lets the doctor amend it for 24 hours, telling the patient', async () => {
    await checkIn();
    await post(doctor, `/visits/${visitId}/finish`, { notes: 'x' }).expect(200);
    await request(app).get(`/api/v1/visits/${visitId}/prescription.pdf`).set(as(patient.token)).expect(404);
    const amend = (body: object) =>
      request(app).patch(`/api/v1/visits/${visitId}`).set(as(doctor.token)).send(body);
    await amend({ prescription }).expect(200);
    const second = await amend({ prescription: { diagnosis: 'Dengue' }, notes: '' }).expect(200);
    expect(second.body.data.prescription).toMatchObject({ diagnosis: 'Dengue', version: 2, medicines: [] });
    expect(second.body.data).not.toHaveProperty('doctorNotes');
    expect(second.body.data.appointment).not.toHaveProperty('followUpDate');
    expect((await messages()).map((m) => m.event)).toEqual([
      'visit.completed',
      'visit.prescription_issued',
      'visit.prescription_updated',
    ]);
    await AppointmentModel.updateOne(
      { _id: visitId },
      { completedAt: new Date(Date.now() - 25 * 3_600_000) },
    );
    await amend({ prescription }).expect(400);
    expect((await visit(doctor)).canEdit).toBe(false);
  });

  it('tells the patient when the front desk completes it, and can be undone for a few minutes', async () => {
    await checkIn();
    const complete = () =>
      request(app)
        .patch(`/api/v1/appointments/${visitId}/status`)
        .set(as(admin.token))
        .send({ status: 'completed' });
    expect((await complete().expect(200)).body.data.undoUntil).toBeDefined();
    expect(await messages()).toHaveLength(1);

    await post(patient, `/appointments/${visitId}/reopen`).expect(403);
    expect((await post(admin, `/appointments/${visitId}/reopen`).expect(200)).body.data.status).toBe(
      'checked_in',
    );
    await complete().expect(200);
    expect(await messages()).toHaveLength(1); // not told twice

    await AppointmentModel.updateOne({ _id: visitId }, { completedAt: new Date(Date.now() - 11 * 60_000) });
    await post(admin, `/appointments/${visitId}/reopen`).expect(400);
  });

  const complete = async (body: object = { prescription }) => {
    await checkIn();
    return (await post(doctor, `/visits/${visitId}/finish`, body).expect(200)).body.data;
  };
  const get = (who: Who, path: string) => request(app).get(`/api/v1${path}`).set(as(who.token));

  it('lists completed visits apart from cancelled and missed ones', async () => {
    const list = async (scope: string) =>
      (await get(patient, `/appointments/mine?scope=${scope}`).expect(200)).body.data.map(
        (a: { id: string }) => a.id,
      );
    await complete();
    const book = async (time: string) =>
      (
        await post(patient, '/appointments', {
          doctorId,
          date: addHospitalDays(hospitalToday(), 2),
          time,
        }).expect(201)
      ).body.data.id as string;
    const cancelled = await book('09:20');
    const lapsed = await book('09:40');
    await payInApp(app, patient.token, 'appointment', lapsed);
    await post(patient, `/appointments/${cancelled}/cancel`).expect(200);
    // Never came, and nobody closed it.
    const past = new Date(Date.now() - 5 * 24 * 3_600_000);
    await AppointmentModel.updateOne(
      { _id: lapsed },
      { date: addHospitalDays(hospitalToday(), -5), startsAt: past, endsAt: past },
    );

    expect(await list('upcoming')).toEqual([]);
    expect(await list('completed')).toEqual([visitId]);
    expect((await list('cancelled')).sort()).toEqual([cancelled, lapsed].sort());
    expect(await list('past')).toHaveLength(3);
  });

  it("lists hospital prescriptions with their branch, and links the hospital's own tests", async () => {
    const cbc = (
      await post(admin, '/diagnostics/tests', {
        name: 'Complete Blood Count',
        code: 'CBC',
        category: 'Pathology',
        turnaroundHours: 6,
        price: 350,
        branchIds: [branchId],
      }).expect(201)
    ).body.data.id;
    await checkIn();
    const tests = [
      { name: 'cbc', instructions: 'Fasting' },
      { name: 'Sleep study' },
      { testId: 'f'.repeat(24), name: 'Gone' },
    ];
    await request(app)
      .patch(`/api/v1/visits/${visitId}`)
      .set(as(doctor.token))
      .send({ prescription: { ...prescription, tests } })
      .expect(200);
    const mine = () => get(patient, '/visits/prescriptions/mine').expect(200);
    expect((await mine()).body.data).toEqual([]); // still the doctor's draft
    await post(doctor, `/visits/${visitId}/finish`).expect(200);

    const res = await mine();
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({
      mode: 'in_person',
      appointmentId: visitId,
      branch: { id: branchId, name: 'Main' },
      tests: [
        { testId: cbc, name: 'Complete Blood Count', instructions: 'Fasting' },
        { name: 'Sleep study' },
        { name: 'Gone' },
      ],
    });
    expect(res.body.data[0].tests[1]).not.toHaveProperty('testId');
    expect(res.body.data[0].tests[2]).not.toHaveProperty('testId');
    expect((await get(other, '/visits/prescriptions/mine').expect(200)).body.data).toEqual([]);
    const found = await get(patient, `/diagnostics/tests?ids=${cbc}&branchId=${branchId}`).expect(200);
    expect(found.body.data).toHaveLength(1);
  });

  it("gives a paid visit's own invoice, and nobody else's", async () => {
    const invoice = (who: Who, id = visitId) =>
      get(who, `/payments/invoice.pdf?purpose=appointment&referenceId=${id}`);
    // Paid online when booked in the app.
    const file = await invoice(patient).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toMatch(/attachment; filename=".+\.pdf"/);
    await invoice(other).expect(404);

    // Booked by the hospital: no invoice until it is paid at the counter.
    const byPhone = (
      await post(admin, '/appointments', {
        patientId: patient.id,
        doctorId,
        date: addHospitalDays(hospitalToday(), 2),
        time: '09:00',
      }).expect(201)
    ).body.data.id as string;
    await invoice(patient, byPhone).expect(404);
    await post(admin, '/payments/counter', {
      purpose: 'appointment',
      referenceId: byPhone,
      method: 'cash',
    }).expect(201);
    await invoice(patient, byPhone).expect(200);
  });

  describe('follow-up price', () => {
    const rule = (body: object) =>
      request(app).patch('/api/v1/settings').set(as(admin.token)).send(body).expect(200);
    const inDays = (n: number) => addHospitalDays(hospitalToday(), n);
    const quote = async (days: number, who = patient) =>
      (await get(who, `/appointments/quote?doctorId=${doctorId}&date=${inDays(days)}`).expect(200)).body.data;
    const book = async (days: number, time: string, who = patient) =>
      (await post(who, '/appointments', { doctorId, date: inDays(days), time }).expect(201)).body.data;

    it('is the full fee until the hospital decides otherwise', async () => {
      await complete();
      expect(await quote(3)).toEqual({ baseFee: 500, discount: 0, fee: 500, reason: 'standard' });
    });

    it('applies once per visit, within its days, only to the person it was advised to', async () => {
      await rule({ followUpCharge: 'free', followUpValidityDays: 7 });
      expect((await quote(3)).fee).toBe(500); // nothing to follow up yet
      await complete();

      expect(await quote(7)).toMatchObject({
        fee: 0,
        reason: 'follow_up',
        followUp: { visitDate: hospitalToday(), validUntil: inDays(7), charge: 'free' },
      });
      // Too late for it: full fee, but the patient is told until when.
      expect(await quote(8)).toMatchObject({
        fee: 500,
        reason: 'standard',
        followUp: { validUntil: inDays(7) },
      });
      expect(await quote(3, other)).toMatchObject({ fee: 500 });

      // Nothing to pay: confirmed straight away, without the payment gateway.
      const followUp = await book(3, '09:00');
      expect(followUp).toMatchObject({
        status: 'booked',
        baseFee: 500,
        fee: 0,
        paymentStatus: 'waived',
        followUpPrice: { validUntil: inDays(7) },
      });
      expect(await book(4, '09:00')).toMatchObject({ fee: 500, status: 'pending_payment' }); // one only

      const move = (days: number) =>
        post(patient, `/appointments/${followUp.id}/reschedule`, { date: inDays(days), time: '10:00' });
      expect((await move(9).expect(400)).body.error.message).toMatch(/follow-up price is valid until/);
      await move(5).expect(200);

      // Cancelled: it can be booked again.
      await post(patient, `/appointments/${followUp.id}/cancel`).expect(200);
      expect((await book(6, '09:00')).fee).toBe(0);
    });

    it('can be a discount, and needs the doctor to have advised a follow-up', async () => {
      await rule({ followUpCharge: 'discounted', followUpDiscountPercent: 40, followUpValidityDays: 15 });
      await complete({ prescription: { diagnosis: 'Viral fever' } });
      expect((await quote(3)).fee).toBe(500);
      await request(app)
        .patch(`/api/v1/visits/${visitId}`)
        .set(as(doctor.token))
        .send({ prescription })
        .expect(200);
      expect(await quote(3)).toMatchObject({ baseFee: 500, discount: 200, fee: 300, reason: 'follow_up' });
      expect(
        (
          await post(admin, '/appointments', {
            patientId: patient.id,
            doctorId,
            date: inDays(3),
            time: '09:00',
          }).expect(201)
        ).body.data.fee,
      ).toBe(300);
    });
  });

  it('takes one rating from the patient, once the visit is complete', async () => {
    const rate = (who: Who, body: object) => post(who, `/visits/${visitId}/feedback`, body);
    await checkIn();
    await rate(patient, { rating: 5 }).expect(400);
    await post(doctor, `/visits/${visitId}/finish`).expect(200);
    await rate(patient, { rating: 6 }).expect(422);
    await rate(other, { rating: 1 }).expect(404);
    await rate(admin, { rating: 5 }).expect(403);
    const rated = await rate(patient, { rating: 4, comment: 'Kind and clear' }).expect(200);
    expect(rated.body.data.appointment.feedback).toMatchObject({ rating: 4, comment: 'Kind and clear' });
    await rate(patient, { rating: 1 }).expect(409);

    // The hospital sees it: the doctor's average, and the comment.
    const summary = await request(app).get('/api/v1/appointments/ratings').set(as(admin.token)).expect(200);
    expect(summary.body.data.doctors).toEqual([{ doctorId, average: 4, count: 1 }]);
    const ratings = await request(app)
      .get(`/api/v1/appointments/ratings/${doctorId}`)
      .set(as(admin.token))
      .expect(200);
    expect(ratings.body.data).toMatchObject({ average: 4, count: 1 });
    expect(ratings.body.data.items[0].feedback).toMatchObject({ rating: 4, comment: 'Kind and clear' });
    await request(app).get('/api/v1/appointments/ratings').set(as(patient.token)).expect(403);
  });
});
