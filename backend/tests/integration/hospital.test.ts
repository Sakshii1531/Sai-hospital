import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { payInApp } from '../helpers/pay.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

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

const daysFromToday = (days: number) => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

describe('hospital setup and booking', () => {
  let admin: string;
  let patient: { token: string; id: string };
  let doctorId: string;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeEach(async () => {
    admin = (await tokenFor('admin')).token;
    patient = await tokenFor('patient');

    const branch = await request(app)
      .post('/api/v1/branches')
      .set(as(admin))
      .send({
        name: 'Sai Hospital Main',
        code: 'main',
        address: '12 MG Road',
        city: 'Pune',
        phone: '+91 20 1234 5678',
      })
      .expect(201);
    expect(branch.body.data.code).toBe('MAIN');

    const department = await request(app)
      .post('/api/v1/departments')
      .set(as(admin))
      .send({ name: 'Cardiology' })
      .expect(201);

    const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '10:00' }));
    const doctor = await request(app)
      .post('/api/v1/doctors')
      .set(as(admin))
      .send({
        name: 'Dr. Arjun Mehta',
        branchId: branch.body.data.id,
        departmentId: department.body.data.id,
        qualification: 'MD, DM Cardiology',
        experienceYears: 14,
        consultationFee: 800,
        slotMinutes: 20,
        schedule: everyDay,
      })
      .expect(201);
    doctorId = doctor.body.data.id;
    expect(doctor.body.data.branch.name).toBe('Sai Hospital Main');
  });

  it('only lets admins change the catalogue', async () => {
    await request(app)
      .post('/api/v1/departments')
      .set(as(patient.token))
      .send({ name: 'Neurology' })
      .expect(403);
  });

  it('keeps branch locations and one primary branch, for picking the nearest', async () => {
    const first = (await request(app).get('/api/v1/branches').expect(200)).body.data[0];
    expect(first).toMatchObject({ latitude: null, longitude: null, isPrimary: false });
    const patch = (id: string, body: object) =>
      request(app).patch(`/api/v1/branches/${id}`).set(as(admin)).send(body);

    await patch(first.id, { latitude: 18.52, longitude: 73.85, isPrimary: true }).expect(200);
    const second = await request(app)
      .post('/api/v1/branches')
      .set(as(admin))
      .send({
        name: 'Sai Hospital West',
        code: 'west',
        address: '8 Baner Road',
        city: 'Pune',
        phone: '+91 20 1234 5679',
        latitude: 0,
        longitude: 73.78,
        isPrimary: true,
      })
      .expect(201);
    expect(second.body.data).toMatchObject({ latitude: 0, longitude: 73.78, isPrimary: true });

    // Public, and the newer primary replaced the older one
    const listed = (await request(app).get('/api/v1/branches').expect(200)).body.data;
    expect(listed.find((b: { id: string }) => b.id === first.id)).toMatchObject({
      latitude: 18.52,
      longitude: 73.85,
      isPrimary: false,
    });

    // Opening hours: optional, and "" clears them
    const timed = await patch(first.id, { timings: ' Mon–Sat, 8 AM – 9 PM ' }).expect(200);
    expect(timed.body.data.timings).toBe('Mon–Sat, 8 AM – 9 PM');
    expect((await patch(first.id, { timings: '' }).expect(200)).body.data).not.toHaveProperty('timings');
    await patch(first.id, { timings: 'x'.repeat(121) }).expect(422);

    // Both or neither, and within range; clearing needs both too
    await patch(first.id, { latitude: 18.52 }).expect(422);
    await patch(first.id, { latitude: null, longitude: 73.85 }).expect(422);
    await patch(first.id, { latitude: 91, longitude: 73.85 }).expect(422);
    const cleared = await patch(first.id, { latitude: null, longitude: null }).expect(200);
    expect(cleared.body.data).toMatchObject({ latitude: null, longitude: null });
  });

  it('opens the catalogue to website visitors, read-only', async () => {
    await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin))
      .send({ email: 'arjun@example.com', phone: '+91 98765 00000' })
      .expect(200);

    // Signed out: active doctors without their personal contact details
    const doctors = await request(app).get('/api/v1/doctors').expect(200);
    expect(doctors.body.data).toHaveLength(1);
    expect(doctors.body.data[0]).toMatchObject({ name: 'Dr. Arjun Mehta', consultationFee: 800 });
    expect(doctors.body.data[0]).not.toHaveProperty('email');
    expect(doctors.body.data[0]).not.toHaveProperty('phone');
    await request(app).get(`/api/v1/doctors/${doctorId}`).expect(200);
    for (const path of [
      '/branches',
      '/departments',
      '/diagnostics/tests',
      '/diagnostics/tests/categories',
      '/memberships/plans',
    ])
      await request(app).get(`/api/v1${path}`).expect(200);

    // Admins still see contact details
    const forAdmin = await request(app).get(`/api/v1/doctors/${doctorId}`).set(as(admin)).expect(200);
    expect(forAdmin.body.data.email).toBe('arjun@example.com');

    // Inactive records stay hidden, even when asked for
    await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    expect((await request(app).get('/api/v1/doctors?isActive=false').expect(200)).body.data).toHaveLength(0);
    await request(app).get(`/api/v1/doctors/${doctorId}`).expect(404);

    // Nothing to change, and nothing personal, without signing in
    await request(app).post('/api/v1/departments').send({ name: 'Neurology' }).expect(401);
    await request(app).patch(`/api/v1/doctors/${doctorId}`).send({ isActive: true }).expect(401);
    await request(app).get('/api/v1/memberships').expect(401);
    await request(app).get('/api/v1/memberships/mine').expect(401);
    await request(app).get('/api/v1/appointments/mine').expect(401);
    // A bad token is still rejected, so the app knows to refresh it
    await request(app).get('/api/v1/doctors').set(as('not-a-token')).expect(401);
  });

  it('rejects duplicate department names, case-insensitively', async () => {
    await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'cardiology' }).expect(409);
  });

  it('rejects overlapping schedule windows', async () => {
    const res = await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin))
      .send({
        schedule: [
          { day: 1, start: '09:00', end: '12:00' },
          { day: 1, start: '11:00', end: '13:00' },
        ],
      })
      .expect(422);
    expect(JSON.stringify(res.body.error.details)).toMatch(/overlap/);
  });

  it('hides inactive doctors from patients but not from admins', async () => {
    const patched = await request(app)
      .patch(`/api/v1/doctors/${doctorId}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    // A partial update must not reset fields that have create-time defaults.
    expect(patched.body.data.schedule).toHaveLength(7);
    expect(patched.body.data.slotMinutes).toBe(20);

    const forPatient = await request(app)
      .get('/api/v1/doctors?isActive=false')
      .set(as(patient.token))
      .expect(200);
    expect(forPatient.body.data).toHaveLength(0);

    const forAdmin = await request(app).get('/api/v1/doctors?isActive=false').set(as(admin)).expect(200);
    expect(forAdmin.body.data).toHaveLength(1);
  });

  it("uploads, serves, replaces and removes a doctor's photo", async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64),
    ]);
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
    const put = (token: string, file: Buffer, name: string) =>
      request(app).put(`/api/v1/doctors/${doctorId}/photo`).set(as(token)).attach('photo', file, name);

    await put(patient.token, png, 'face.png').expect(403);
    // The real content decides, not the file name
    await put(admin, Buffer.from('%PDF-1.4 not an image'), 'face.png').expect(400);
    await request(app).put(`/api/v1/doctors/${doctorId}/photo`).set(as(admin)).expect(400);
    await put(admin, Buffer.alloc(2 * 1024 * 1024 + 1, 0xff), 'huge.jpg').expect(400);

    const first = await put(admin, png, 'face.png').expect(200);
    const firstUrl = first.body.data.photoUrl as string;
    expect(firstUrl).toMatch(/^\/media\/doctors\/[\w-]+\.png$/);

    // Public: no token needed, cacheable, and patients see it on the doctor
    const served = await request(app).get(`/api/v1${firstUrl}`).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cache-control']).toContain('immutable');
    const seen = await request(app).get(`/api/v1/doctors/${doctorId}`).set(as(patient.token)).expect(200);
    expect(seen.body.data.photoUrl).toBe(firstUrl);

    // Replacing deletes the old file
    const second = await put(admin, jpg, 'new.jpg').expect(200);
    expect(second.body.data.photoUrl).toMatch(/\.jpg$/);
    await request(app).get(`/api/v1${firstUrl}`).expect(404);

    const removed = await request(app).delete(`/api/v1/doctors/${doctorId}/photo`).set(as(admin)).expect(200);
    expect(removed.body.data.photoUrl).toBeUndefined();
    await request(app).get(`/api/v1${second.body.data.photoUrl}`).expect(404);

    // /media never reaches outside the public folder
    await request(app).get('/api/v1/media/..%2F..%2Fpackage.json').expect(404);
  });

  it('books from schedule-based availability and prevents double booking', async () => {
    const date = daysFromToday(1);
    const availability = await request(app)
      .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${date}`)
      .set(as(patient.token))
      .expect(200);
    expect(availability.body.data.slots.map((s: { time: string }) => s.time)).toEqual([
      '09:00',
      '09:20',
      '09:40',
    ]);

    // Booked in the app: the slot is held while the patient pays online, and nothing is confirmed yet.
    const booked = await request(app)
      .post('/api/v1/appointments')
      .set(as(patient.token))
      .send({ doctorId, date, time: '09:20' })
      .expect(201);
    expect(booked.body.data).toMatchObject({
      time: '09:20',
      token: 1,
      fee: 800,
      status: 'pending_payment',
      paymentStatus: 'unpaid',
    });
    const holdFor = Date.parse(booked.body.data.holdExpiresAt) - Date.now();
    expect(holdFor).toBeGreaterThan(14 * 60_000);
    expect(holdFor).toBeLessThanOrEqual(15 * 60_000);
    // Not at the counter: only the online payment confirms it.
    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: booked.body.data.id, method: 'cash' })
      .expect(400);
    await payInApp(app, patient.token, 'appointment', booked.body.data.id);
    const confirmed = await request(app)
      .get(`/api/v1/appointments/${booked.body.data.id}`)
      .set(as(patient.token))
      .expect(200);
    expect(confirmed.body.data).toMatchObject({ status: 'booked', paymentStatus: 'paid' });
    expect(confirmed.body.data.holdExpiresAt).toBeUndefined();

    const other = await tokenFor('patient', 'second@example.com');
    await request(app)
      .post('/api/v1/appointments')
      .set(as(other.token))
      .send({ doctorId, date, time: '09:20' })
      .expect(409);
    await request(app)
      .post('/api/v1/appointments')
      .set(as(other.token))
      .send({ doctorId, date, time: '09:10' })
      .expect(400);

    const after = await request(app)
      .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${date}`)
      .set(as(patient.token));
    expect(after.body.data.slots.find((s: { time: string }) => s.time === '09:20').available).toBe(false);

    const mine = await request(app).get('/api/v1/appointments/mine').set(as(patient.token)).expect(200);
    expect(mine.body.data).toHaveLength(1);
    // Patients can't see other patients' appointments
    await request(app).get(`/api/v1/appointments/${booked.body.data.id}`).set(as(other.token)).expect(404);
  });

  it('frees the slot when a patient cancels before paying', async () => {
    const date = daysFromToday(2);
    const booked = await request(app)
      .post('/api/v1/appointments')
      .set(as(patient.token))
      .send({ doctorId, date, time: '09:00' })
      .expect(201);
    await request(app)
      .post(`/api/v1/appointments/${booked.body.data.id}/cancel`)
      .set(as(patient.token))
      .send({ reason: 'Travelling' })
      .expect(200);
    await request(app)
      .post('/api/v1/appointments')
      .set(as(patient.token))
      .send({ doctorId, date, time: '09:00' })
      .expect(201);
  });

  it('runs the live queue: call in, now serving, patients ahead and expected time', async () => {
    const others = await Promise.all([
      tokenFor('patient', 'p2@example.com'),
      tokenFor('patient', 'p3@example.com'),
    ]);
    const tomorrow = daysFromToday(1);
    const bookAs = async (token: string, time: string) => {
      const { body } = await request(app)
        .post('/api/v1/appointments')
        .set(as(token))
        .send({ doctorId, date: tomorrow, time })
        .expect(201);
      await payInApp(app, token, 'appointment', body.data.id);
      return body.data.id as string;
    };
    const first = await bookAs(others[0]!.token, '09:00');
    const second = await bookAs(others[1]!.token, '09:20');
    const mine = await bookAs(patient.token, '09:40');

    // Tomorrow: not live yet
    const upcoming = await request(app)
      .get(`/api/v1/appointments/${mine}/queue`)
      .set(as(patient.token))
      .expect(200);
    expect(upcoming.body.data).toMatchObject({ phase: 'upcoming', ahead: null, nowServingToken: null });
    await request(app).post(`/api/v1/appointments/${first}/call`).set(as(admin)).expect(400);

    // Move the day to today, the slots from 2 minutes from now (nobody late yet)
    const base = Date.now() + 2 * 60_000;
    for (const [i, id] of [first, second, mine].entries()) {
      const startsAt = new Date(base + i * 20 * 60_000);
      await AppointmentModel.updateOne(
        { _id: id },
        { date: hospitalToday(), startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
      );
    }
    const queueOf = (id: string, token = patient.token) =>
      request(app)
        .get(`/api/v1/appointments/${id}/queue`)
        .set(as(token))
        .expect(200)
        .then((r) => r.body.data);

    let status = await queueOf(mine);
    expect(status).toMatchObject({ phase: 'waiting', ahead: 2, nowServingToken: null, checkedIn: false });

    // Front desk calls the first patient in (checks them in on the way)
    const called = await request(app).post(`/api/v1/appointments/${first}/call`).set(as(admin)).expect(200);
    expect(called.body.data).toMatchObject({ status: 'checked_in' });
    expect(called.body.data.calledAt).toBeDefined();
    status = await queueOf(mine);
    expect(status).toMatchObject({ phase: 'waiting', ahead: 1, nowServingToken: called.body.data.token });
    // One ahead + one with the doctor, 20 minutes each: about 40 minutes, but not before my 42-minute slot
    const wait = Date.parse(status.expectedAt) - Date.now();
    expect(wait).toBeGreaterThan(40 * 60_000);
    expect(wait).toBeLessThan(43 * 60_000);
    expect(status.checkInBy).toBe(new Date(base + 40 * 60_000 + 15 * 60_000).toISOString());
    expect((await queueOf(first, others[0]!.token)).phase).toBe('your_turn');

    // The board: who's in, who's next (only checked-in patients can be called next)
    const board = await request(app)
      .get('/api/v1/appointments/queue')
      .query({ doctorId })
      .set(as(admin))
      .expect(200);
    expect(board.body.data).toMatchObject({
      nowServingId: first,
      nextId: null,
      slotMinutes: 20,
      summary: { waiting: 2, arrived: 0, completed: 0, noShow: 0 },
    });
    expect(board.body.data.entries.map((e: { id: string }) => e.id)).toEqual([first, second, mine]);
    await request(app)
      .patch(`/api/v1/appointments/${second}/status`)
      .set(as(admin))
      .send({ status: 'checked_in' })
      .expect(200);
    const board2 = await request(app).get('/api/v1/appointments/queue').query({ doctorId }).set(as(admin));
    expect(board2.body.data).toMatchObject({ nextId: second, summary: { arrived: 1 } });

    // First is done, second called: I'm next
    await request(app)
      .patch(`/api/v1/appointments/${first}/status`)
      .set(as(admin))
      .send({ status: 'completed' })
      .expect(200);
    await request(app).post(`/api/v1/appointments/${second}/call`).set(as(admin)).expect(200);
    expect(await queueOf(mine)).toMatchObject({
      ahead: 0,
      nowServingToken: board.body.data.entries[1].token,
    });
    expect((await queueOf(first, others[0]!.token)).phase).toBe('done');
    await request(app).post(`/api/v1/appointments/${first}/call`).set(as(admin)).expect(400);

    // Only the patient's own visit, and only admins see the board or call in
    await request(app).get(`/api/v1/appointments/${first}/queue`).set(as(patient.token)).expect(404);
    await request(app)
      .get('/api/v1/appointments/queue')
      .query({ doctorId })
      .set(as(patient.token))
      .expect(403);
    await request(app).post(`/api/v1/appointments/${mine}/call`).set(as(patient.token)).expect(403);
  });

  it('reschedules a visit to a free slot, keeping its fee, up to the patient limit', async () => {
    const day1 = daysFromToday(1);
    const day2 = daysFromToday(2);
    /** Booked in the app and paid. */
    const book = async (token: string, date: string, time: string) => {
      const { body } = await request(app)
        .post('/api/v1/appointments')
        .set(as(token))
        .send({ doctorId, date, time })
        .expect(201);
      await payInApp(app, token, 'appointment', body.data.id);
      return (await request(app).get(`/api/v1/appointments/${body.data.id}`).set(as(token)).expect(200)).body
        .data;
    };
    const move = (token: string, id: string, date: string, time: string) =>
      request(app).post(`/api/v1/appointments/${id}/reschedule`).set(as(token)).send({ date, time });

    // Not paid yet: nothing to move.
    const unpaid = (
      await request(app)
        .post('/api/v1/appointments')
        .set(as(patient.token))
        .send({ doctorId, date: day2, time: '09:40' })
        .expect(201)
    ).body.data;
    expect((await move(patient.token, unpaid.id, day2, '09:00').expect(400)).body.error.message).toMatch(
      /Pay/,
    );
    await request(app).post(`/api/v1/appointments/${unpaid.id}/cancel`).set(as(patient.token)).expect(200);

    const visit = await book(patient.token, day1, '09:00');
    expect(visit).toMatchObject({ rescheduleCount: 0, canReschedule: true });
    const other = await tokenFor('patient', 'second@example.com');
    await book(other.token, day1, '09:20');

    // Not onto a taken slot, the same slot, or a time the doctor isn't in; not someone else's visit
    await move(patient.token, visit.id, day1, '09:20').expect(409);
    await move(patient.token, visit.id, day1, '09:00').expect(400);
    await move(patient.token, visit.id, day1, '11:00').expect(400);
    await move(other.token, visit.id, day1, '09:40').expect(404);

    // Same day keeps the token; another day takes the next token there
    const moved = (await move(patient.token, visit.id, day1, '09:40').expect(200)).body.data;
    expect(moved).toMatchObject({
      time: '09:40',
      token: 1,
      fee: 800,
      rescheduleCount: 1,
      canReschedule: true,
    });
    expect(moved.originalStartsAt).toBe(visit.startsAt);
    const slots = await request(app)
      .get(`/api/v1/appointments/availability?doctorId=${doctorId}&date=${day1}`)
      .set(as(patient.token));
    expect(slots.body.data.slots.find((s: { time: string }) => s.time === '09:00').available).toBe(true);

    const again = (await move(patient.token, visit.id, day2, '09:00').expect(200)).body.data;
    expect(again).toMatchObject({ date: day2, rescheduleCount: 2, canReschedule: false });
    expect(again.originalStartsAt).toBe(visit.startsAt); // still the first booking
    await move(patient.token, visit.id, day2, '09:20').expect(400); // patient limit reached

    // The front desk can still move it
    const byDesk = await move(admin, visit.id, day2, '09:20').expect(200);
    expect(byDesk.body.data).toMatchObject({ time: '09:20', rescheduleCount: 3 });

    // Paid: the patient can't cancel it themselves; once the hospital has, it can't be moved
    await request(app).post(`/api/v1/appointments/${visit.id}/cancel`).set(as(patient.token)).expect(400);
    await request(app)
      .patch(`/api/v1/appointments/${visit.id}/status`)
      .set(as(admin))
      .send({ status: 'cancelled' })
      .expect(200);
    await move(admin, visit.id, day2, '09:40').expect(400);
  });

  it('lets the front desk book for a patient and move it through its lifecycle', async () => {
    const date = daysFromToday(1);
    await request(app)
      .post('/api/v1/appointments')
      .set(as(admin))
      .send({ doctorId, date, time: '09:40' })
      .expect(400);
    const booked = await request(app)
      .post('/api/v1/appointments')
      .set(as(admin))
      .send({ doctorId, date, time: '09:40', patientId: patient.id })
      .expect(201);
    expect(booked.body.data.bookedBy).toBe('admin');

    const id = booked.body.data.id;
    const setStatus = (appointmentId: string, status: string) =>
      request(app).patch(`/api/v1/appointments/${appointmentId}/status`).set(as(admin)).send({ status });

    await setStatus(id, 'completed').expect(400);
    // Too early: check-in opens on the day, no-show only after the appointment time
    const early = await setStatus(id, 'checked_in').expect(400);
    expect(early.body.error.message).toMatch(/on the appointment day/);
    expect((await setStatus(id, 'no_show').expect(400)).body.error.message).toMatch(
      /after the appointment time/,
    );

    // The appointment time arrives (moved to 5 minutes ago today: still in the grace minutes)
    const moveTo = (appointmentId: string, date: string, startsAt: Date) =>
      AppointmentModel.updateOne(
        { _id: appointmentId },
        { date, startsAt, endsAt: new Date(startsAt.getTime() + 15 * 60_000) },
      );
    await moveTo(id, hospitalToday(), new Date(Date.now() - 5 * 60_000));

    // "Did not come" (its older name too) marks it missed: the slot is let go, the booking stays usable
    const marked = (await setStatus(id, 'no_show').expect(200)).body.data;
    expect(marked).toMatchObject({
      status: 'missed',
      validUntil: hospitalToday(),
      checkInUntil: hospitalToday(),
    });
    expect(marked.missedAt).toBeDefined();
    expect(await AppointmentModel.findById(id).lean()).toMatchObject({ holdsSlot: false });
    await setStatus(id, 'missed').expect(400); // already
    await setStatus(id, 'booked').expect(400); // not "undone": they check in when they come
    await setStatus(id, 'completed').expect(400);
    // The patient turns up: a walk-in into today's queue, then done
    const walkedIn = (await setStatus(id, 'checked_in').expect(200)).body.data;
    expect(walkedIn).toMatchObject({ status: 'checked_in', date: hospitalToday() });
    expect(Date.now() - Date.parse(walkedIn.startsAt)).toBeLessThan(60_000);
    await setStatus(id, 'completed').expect(200);

    const list = await request(app)
      .get(`/api/v1/appointments?date=${hospitalToday()}&status=completed`)
      .set(as(admin))
      .expect(200);
    expect(list.body.meta.total).toBe(1);

    // Not checked in on an earlier day, valid on that day only (the default): expired by itself
    const other = await request(app)
      .post('/api/v1/appointments')
      .set(as(admin))
      .send({ doctorId, date, time: '09:00', patientId: patient.id })
      .expect(201);
    await moveTo(other.body.data.id, daysFromToday(-1), new Date(Date.now() - 26 * 60 * 60_000));
    const gone = await request(app)
      .get(`/api/v1/appointments/${other.body.data.id}`)
      .set(as(admin))
      .expect(200);
    expect(gone.body.data).toMatchObject({ status: 'expired', canReschedule: false });
    expect((await setStatus(other.body.data.id, 'checked_in').expect(400)).body.error.message).toMatch(
      /expired .* book a new appointment/,
    );
    await setStatus(other.body.data.id, 'no_show').expect(400);
    await setStatus(other.body.data.id, 'cancelled').expect(400);
  });

  it('keeps a missed booking valid for the set days, lists it to call, and queues a late check-in today', async () => {
    const book = (time: string) =>
      request(app)
        .post('/api/v1/appointments')
        .set(as(admin))
        .send({ doctorId, date: daysFromToday(1), time, patientId: patient.id })
        .expect(201);
    // Booked for an earlier day, at 09:00 hospital time
    const backdate = (id: string, daysAgo: number) => {
      const startsAt = new Date(`${daysFromToday(-daysAgo)}T09:00:00+05:30`);
      return AppointmentModel.updateOne(
        { _id: id },
        { date: daysFromToday(-daysAgo), startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
      );
    };
    const setStatus = (id: string, status: string) =>
      request(app).patch(`/api/v1/appointments/${id}/status`).set(as(admin)).send({ status });
    const missed = () => request(app).get('/api/v1/appointments/missed').set(as(admin)).expect(200);

    // Default: valid on the appointment day only. Missed yesterday: expired, nothing to call back
    const yesterday = (await book('09:40')).body.data.id;
    await backdate(yesterday, 1);
    expect((await setStatus(yesterday, 'checked_in').expect(400)).body.error.message).toMatch(
      /book a new appointment/,
    );
    expect((await missed()).body.data).toMatchObject({ total: 0, validityDays: 0 });

    // Admin: bookings stay valid for 2 days after the appointment date
    await request(app)
      .patch('/api/v1/settings')
      .set(as(patient.token))
      .send({ appointmentValidityDays: 2 })
      .expect(403);
    await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ appointmentValidityDays: 31 })
      .expect(422);
    const saved = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ appointmentValidityDays: 2 })
      .expect(200);
    expect(saved.body.data.appointmentValidityDays).toBe(2);

    // A setting changed later doesn't bring an expired booking back
    await setStatus(yesterday, 'checked_in').expect(400);

    // Missed 2 and 3 days ago, under the 2-day rule
    const late = (await book('09:00')).body.data.id;
    const expired = (await book('09:20')).body.data.id;
    await backdate(late, 2);
    await backdate(expired, 3);

    // The front desk sees who to call; the patient still sees the visit as upcoming, missed
    const list = (await missed()).body.data;
    expect(list).toMatchObject({ total: 1, validityDays: 2 });
    expect(list.items[0]).toMatchObject({
      id: late,
      status: 'missed',
      checkInUntil: hospitalToday(),
      validUntil: hospitalToday(),
    });
    const mine = await request(app)
      .get('/api/v1/appointments/mine?scope=upcoming')
      .set(as(patient.token))
      .expect(200);
    expect(mine.body.data.map((a: { id: string }) => a.id)).toEqual([late]);
    expect(mine.body.data[0]).toMatchObject({ status: 'missed', canReschedule: true });
    const closed = await request(app)
      .get('/api/v1/appointments/mine?scope=cancelled')
      .set(as(patient.token))
      .expect(200);
    expect(closed.body.data.map((a: { id: string; status: string }) => [a.id, a.status])).toEqual(
      expect.arrayContaining([
        [yesterday, 'expired'],
        [expired, 'expired'],
      ]),
    );

    // Called the patient: off the list
    const called = await request(app)
      .post(`/api/v1/appointments/${late}/follow-up`)
      .set(as(admin))
      .expect(200);
    expect(called.body.data.followedUpAt).toBeDefined();
    expect((await missed()).body.data.total).toBe(0);

    // Past the validity: can't be checked in
    expect((await setStatus(expired, 'checked_in').expect(400)).body.error.message).toMatch(/expired/);

    // Arrives within the validity: checked in into today's queue, with today's token
    const checkedIn = (await setStatus(late, 'checked_in').expect(200)).body.data;
    expect(checkedIn).toMatchObject({ status: 'checked_in', date: hospitalToday(), token: 1 });
    expect(new Date(checkedIn.missedSlotAt).getTime()).toBe(
      new Date(`${daysFromToday(-2)}T09:00:00+05:30`).getTime(),
    );
    const board = await request(app)
      .get(`/api/v1/appointments/queue?doctorId=${doctorId}`)
      .set(as(admin))
      .expect(200);
    expect(board.body.data).toMatchObject({ nextId: late, summary: { arrived: 1 } });
    const status = await request(app)
      .get(`/api/v1/appointments/${late}/queue`)
      .set(as(patient.token))
      .expect(200);
    expect(status.body.data).toMatchObject({ phase: 'waiting', checkedIn: true });
    await request(app).post(`/api/v1/appointments/${late}/call`).set(as(admin)).expect(200);
    await setStatus(late, 'completed').expect(200);
  });

  it('builds the admin overview from live data', async () => {
    const res = await request(app).get('/api/v1/dashboard/overview').set(as(admin)).expect(200);
    expect(res.body.data.kpis).toMatchObject({ totalPatients: 1, activeDoctors: 1 });
    expect(res.body.data.doctorsToday).toHaveLength(1);
    await request(app).get('/api/v1/dashboard/overview').set(as(patient.token)).expect(403);
  });

  it('manages the diagnostics catalogue and membership plans', async () => {
    const branches = await request(app).get('/api/v1/branches').set(as(admin));
    const branchId = branches.body.data[0].id;

    await request(app)
      .post('/api/v1/diagnostics/tests')
      .set(as(admin))
      .send({
        name: 'Complete blood count',
        code: 'cbc',
        category: 'Pathology',
        turnaroundHours: 6,
        price: 350,
        branchIds: [branchId],
      })
      .expect(201);
    const categories = await request(app).get('/api/v1/diagnostics/tests/categories').set(as(patient.token));
    expect(categories.body.data).toEqual(['Pathology']);

    const plans = (body: object) =>
      request(app)
        .post('/api/v1/memberships/plans')
        .set(as(admin))
        .send({ name: 'gold  VIP', price: 2999, validityDays: 365, ...body });

    // Only catalogue benefits, each with the value its kind needs
    await plans({ benefits: [] }).expect(422);
    await plans({ benefits: [{ key: 'spa_access' }] }).expect(422);
    await plans({ benefits: [{ key: 'consultation_discount', value: 20 }] }).expect(422);
    await plans({ benefits: [{ key: 'consultation_discount', type: 'percent', value: 120 }] }).expect(422);
    await plans({ benefits: [{ key: 'free_health_checkups' }] }).expect(422);
    await plans({ benefits: [{ key: 'emergency_support', value: 3 }] }).expect(422);
    await plans({
      benefits: [{ key: 'emergency_support' }, { key: 'emergency_support' }],
    }).expect(422);

    const plan = await plans({
      benefits: [
        { key: 'emergency_support' },
        { key: 'hospitalisation_discount', type: 'flat', value: 5000 },
        { key: 'consultation_discount', type: 'percent', value: 20 },
      ],
    }).expect(201);
    // Name is capitalised word by word (acronyms kept); benefits stored in catalogue order
    expect(plan.body.data.name).toBe('Gold VIP');
    expect(plan.body.data.benefits).toEqual([
      { key: 'consultation_discount', type: 'percent', value: 20 },
      { key: 'hospitalisation_discount', type: 'flat', value: 5000 },
      { key: 'emergency_support' },
    ]);

    const toggled = await request(app)
      .patch(`/api/v1/memberships/plans/${plan.body.data.id}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    expect(toggled.body.data).toMatchObject({ isActive: false });
    expect(toggled.body.data.benefits).toHaveLength(3);

    const renamed = await request(app)
      .patch(`/api/v1/memberships/plans/${plan.body.data.id}`)
      .set(as(admin))
      .send({ name: 'family care' })
      .expect(200);
    expect(renamed.body.data.name).toBe('Family Care');
  });
});
