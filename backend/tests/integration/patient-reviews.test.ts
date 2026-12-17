import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { patientReviewService } from '../../src/modules/reviews/index.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const DAY = 86_400_000;

async function account(role: 'admin' | 'patient', email: string, name: string) {
  const user = await UserModel.create({ name, email, role, passwordHash: await hashPassword('password123') });
  return { id: user._id.toString(), token: (await signIn(app, email)).body.data.accessToken as string };
}

/**
 * Patients review their own completed bookings (visits, video consultations, home visits, lab
 * tests, home collections): once each, tagged from the booking, editable for 30 days; staff
 * publish them on the website, or hide them.
 */
describe('patient reviews', () => {
  let patient: { id: string; token: string };
  let other: { id: string; token: string };
  let admin: { id: string; token: string };
  let doctorId: Types.ObjectId;
  let branchId: Types.ObjectId;
  let departmentId: Types.ObjectId;

  const raw = (name: string) => mongoose.connection.collection(name);
  const visit = async (extra: Record<string, unknown> = {}) => {
    const id = new Types.ObjectId();
    const startsAt = new Date(Date.now() - 2 * DAY);
    await raw('appointments').insertOne({
      _id: id,
      patientId: new Types.ObjectId(patient.id),
      doctorId,
      departmentId,
      branchId,
      mode: 'in_person',
      status: 'completed',
      date: '2026-12-15',
      time: '10:00',
      startsAt,
      endsAt: new Date(startsAt.getTime() + 20 * 60_000),
      completedAt: new Date(startsAt.getTime() + 25 * 60_000),
      fee: 500,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...extra,
    });
    return id.toString();
  };
  const write = (token: string, body: Record<string, unknown>) =>
    request(app).post('/api/v1/reviews/mine').set(as(token)).send(body);
  const edit = (token: string, id: string, body: Record<string, unknown>) =>
    request(app).patch(`/api/v1/reviews/mine/${id}`).set(as(token)).send(body);
  const publish = (id: string, isActive = true) =>
    request(app).patch(`/api/v1/reviews/${id}`).set(as(admin.token)).send({ isActive });

  beforeEach(async () => {
    patient = await account('patient', 'asha@example.com', 'Asha Rao');
    other = await account('patient', 'ravi@example.com', 'Ravi Kumar');
    admin = await account('admin', 'admin@example.com', 'Admin');
    doctorId = (await raw('doctors').insertOne({ name: 'Dr. Meera Iyer' })).insertedId;
    branchId = (await raw('branches').insertOne({ name: 'Main' })).insertedId;
    departmentId = (await raw('departments').insertOne({ name: 'Cardiology' })).insertedId;
  });

  it('takes one review per completed visit, tagged with its doctor, branch and speciality', async () => {
    const bookingId = await visit();
    const res = await write(patient.token, {
      kind: 'appointment',
      bookingId,
      rating: 5,
      comment: '  Very kind and explained everything.  ',
    }).expect(201);
    expect(res.body.data).toMatchObject({
      kind: 'appointment',
      bookingId,
      service: 'hospital_visit',
      about: 'Dr. Meera Iyer',
      branch: 'Main',
      rating: 5,
      comment: 'Very kind and explained everything.',
      showOnWebsite: true,
      status: 'pending',
      editableUntil: expect.any(String),
    });

    // Once per booking, even from another tab.
    const again = await write(patient.token, { kind: 'appointment', bookingId, rating: 1 }).expect(409);
    expect(again.body.error.message).toMatch(/already reviewed/);

    // It is the visit's rating too: the doctor's average counts it.
    const appt = await AppointmentModel.findById(bookingId).lean().exec();
    expect(appt?.feedback).toMatchObject({ rating: 5, comment: 'Very kind and explained everything.' });

    // Staff see the details: who, which booking, doctor and branch.
    const list = await request(app)
      .get('/api/v1/reviews?source=patient&pending=true')
      .set(as(admin.token))
      .expect(200);
    expect(list.body.data[0]).toMatchObject({
      name: 'Asha R.',
      topic: 'Cardiology',
      source: 'patient',
      pending: true,
      isActive: false,
      patient: { id: patient.id },
      service: 'hospital_visit',
      doctor: { id: doctorId.toString(), name: 'Dr. Meera Iyer' },
      branch: { id: branchId.toString(), name: 'Main' },
      booking: { kind: 'appointment', id: bookingId, ref: expect.stringMatching(/^APT-/) },
    });
  });

  it('refuses bookings that are not done, not theirs, too old, or reviewed by staff', async () => {
    const booked = await visit({ status: 'booked', completedAt: undefined });
    await write(patient.token, { kind: 'appointment', bookingId: booked, rating: 4 }).expect(400);
    const done = await visit();
    await write(other.token, { kind: 'appointment', bookingId: done, rating: 4 }).expect(404);
    await write(admin.token, { kind: 'appointment', bookingId: done, rating: 4 }).expect(403);
    await request(app)
      .post('/api/v1/reviews/mine')
      .send({ kind: 'appointment', bookingId: done, rating: 4 })
      .expect(401);
    await write(patient.token, { kind: 'appointment', bookingId: done, rating: 0 }).expect(422);
    await write(patient.token, { kind: 'appointment', bookingId: done, rating: 6 }).expect(422);
    await write(patient.token, { kind: 'lab_order', bookingId: done, rating: 4 }).expect(404);
    const old = await visit({ completedAt: new Date(Date.now() - 40 * DAY) });
    const late = await write(patient.token, { kind: 'appointment', bookingId: old, rating: 4 }).expect(400);
    expect(late.body.error.message).toMatch(/30 days/);
  });

  it('tags video consultations, home visits, lab tests and home collections by themselves', async () => {
    const video = await visit({ mode: 'video' });
    const home = await visit({ mode: 'home_visit' });
    const order = new Types.ObjectId();
    await raw('laborders').insertOne({
      _id: order,
      orderNo: 'LAB-1001',
      patientId: new Types.ObjectId(patient.id),
      branchId,
      status: 'report_ready',
      reportReadyAt: new Date(),
      items: [{ name: 'Complete blood count' }, { name: 'Lipid profile', cancelledAt: new Date() }],
      updatedAt: new Date(),
    });
    const hc = new Types.ObjectId();
    await raw('homecollectionbookings').insertOne({
      _id: hc,
      bookingNo: 'HC-2001',
      patientId: new Types.ObjectId(patient.id),
      branchId,
      status: 'completed',
      completedAt: new Date(),
      items: [{ name: 'Thyroid profile' }],
      updatedAt: new Date(),
    });
    const unfinished = new Types.ObjectId();
    await raw('laborders').insertOne({
      _id: unfinished,
      orderNo: 'LAB-1002',
      patientId: new Types.ObjectId(patient.id),
      branchId,
      status: 'processing',
      items: [{ name: 'HbA1c' }],
      updatedAt: new Date(),
    });

    const v = (await write(patient.token, { kind: 'appointment', bookingId: video, rating: 4 }).expect(201))
      .body.data;
    expect(v).toMatchObject({ service: 'video_consultation', about: 'Dr. Meera Iyer' });
    const h = (await write(patient.token, { kind: 'appointment', bookingId: home, rating: 4 }).expect(201))
      .body.data;
    expect(h.service).toBe('home_visit');
    const lab = (
      await write(patient.token, {
        kind: 'lab_order',
        bookingId: order.toString(),
        rating: 3,
        comment: 'Quick reports',
      }).expect(201)
    ).body.data;
    // Cancelled tests aren't part of what was reviewed.
    expect(lab).toMatchObject({ service: 'lab_test', about: 'Complete blood count', bookingRef: 'LAB-1001' });
    const col = (
      await write(patient.token, { kind: 'home_collection', bookingId: hc.toString(), rating: 5 }).expect(201)
    ).body.data;
    expect(col).toMatchObject({
      service: 'home_collection',
      about: 'Thyroid profile',
      bookingRef: 'HC-2001',
    });
    await write(patient.token, { kind: 'lab_order', bookingId: unfinished.toString(), rating: 5 }).expect(
      400,
    );

    // Stars only, or kept private: nothing for staff to publish.
    expect(v.status).toBe('private');
    expect(lab.status).toBe('pending');

    const mine = await request(app).get('/api/v1/reviews/mine').set(as(patient.token)).expect(200);
    expect(mine.body.data).toHaveLength(4);
    expect(
      (await request(app).get('/api/v1/reviews/mine').set(as(other.token)).expect(200)).body.data,
    ).toEqual([]);
  });

  it('lets staff publish with consent only, and takes an edited review off the website', async () => {
    const id = (
      await write(patient.token, {
        kind: 'appointment',
        bookingId: await visit(),
        rating: 5,
        comment: 'Clean hospital and short wait.',
      }).expect(201)
    ).body.data.id;
    const quiet = (
      await write(patient.token, {
        kind: 'appointment',
        bookingId: await visit(),
        rating: 4,
        comment: 'Good, but please keep it private.',
        showOnWebsite: false,
      }).expect(201)
    ).body.data.id;
    const starsOnly = (
      await write(patient.token, { kind: 'appointment', bookingId: await visit(), rating: 4 }).expect(201)
    ).body.data.id;

    await publish(quiet).expect(400);
    await publish(starsOnly).expect(400);
    // Staff can't change a patient's words or stars.
    await request(app)
      .patch(`/api/v1/reviews/${id}`)
      .set(as(admin.token))
      .send({ text: 'Best hospital ever!!' })
      .expect(400);
    await publish(id).expect(200);

    // On the website: what is shown, nothing about the patient or the booking.
    const site = await request(app).get('/api/v1/reviews').expect(200);
    expect(site.body.data).toHaveLength(1);
    expect(site.body.data[0]).toEqual({
      id,
      name: 'Asha R.',
      topic: 'Cardiology',
      rating: 5,
      text: 'Clean hospital and short wait.',
      order: expect.any(Number),
      isActive: true,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    // Asking for hidden ones or details as a visitor or patient changes nothing.
    const peek = await request(app)
      .get('/api/v1/reviews?isActive=false&source=patient')
      .set(as(patient.token))
      .expect(200);
    expect(peek.body.data.map((r: { id: string }) => r.id)).toEqual([id]);
    await request(app).get(`/api/v1/reviews/${quiet}`).expect(404);
    expect(
      (await request(app).get('/api/v1/reviews/mine').set(as(patient.token))).body.data.find(
        (r: { id: string }) => r.id === id,
      ).status,
    ).toBe('published');

    // The patient edits it: off the website until staff look again; the visit's rating follows.
    const edited = await edit(patient.token, id, {
      rating: 3,
      comment: 'Clean, but the wait was long.',
    }).expect(200);
    expect(edited.body.data).toMatchObject({ rating: 3, status: 'pending' });
    expect((await request(app).get('/api/v1/reviews').expect(200)).body.data).toEqual([]);
    const appt = await AppointmentModel.findById(edited.body.data.bookingId).lean().exec();
    expect(appt?.feedback).toMatchObject({ rating: 3, comment: 'Clean, but the wait was long.' });

    // Removing the comment, or withdrawing consent, leaves nothing to publish.
    expect((await edit(patient.token, id, { comment: '' }).expect(200)).body.data).toMatchObject({
      status: 'private',
    });
    expect(
      (await edit(patient.token, id, { comment: 'Clean.', showOnWebsite: false }).expect(200)).body.data
        .status,
    ).toBe('private');
    await edit(patient.token, id, {}).expect(422);
    await edit(other.token, id, { rating: 1 }).expect(404);

    // Staff can hide one at any time.
    await edit(patient.token, id, { showOnWebsite: true }).expect(200);
    await publish(id).expect(200);
    await publish(id, false).expect(200);
    expect((await request(app).get('/api/v1/reviews').expect(200)).body.data).toEqual([]);
  });

  it('stops edits after 30 days, and removes a deleted account’s reviews', async () => {
    const bookingId = await visit({ completedAt: new Date(Date.now() - 29 * DAY) });
    const id = (await write(patient.token, { kind: 'appointment', bookingId, rating: 4 }).expect(201)).body
      .data.id;
    await mongoose.connection
      .collection('reviews')
      .updateOne(
        { _id: new Types.ObjectId(id) },
        { $set: { 'booking.completedAt': new Date(Date.now() - 31 * DAY) } },
      );
    const res = await edit(patient.token, id, { rating: 5 }).expect(400);
    expect(res.body.error.message).toMatch(/30 days/);
    const mine = await request(app).get('/api/v1/reviews/mine').set(as(patient.token)).expect(200);
    expect(mine.body.data[0].editableUntil).toBeUndefined();

    await patientReviewService.removeAllFor(patient.id);
    expect((await request(app).get('/api/v1/reviews/mine').set(as(patient.token))).body.data).toEqual([]);
  });

  it('orders only the reviews shown on the website', async () => {
    const admins = [];
    for (const name of ['Anita S.', 'Vikram P.']) {
      admins.push(
        (
          await request(app)
            .post('/api/v1/reviews')
            .set(as(admin.token))
            .send({ name, rating: 5, text: 'Wonderful care from everyone.' })
            .expect(201)
        ).body.data.id,
      );
    }
    // A patient's review waiting for staff isn't part of the website's order.
    await write(patient.token, {
      kind: 'appointment',
      bookingId: await visit(),
      rating: 5,
      comment: 'Lovely staff.',
    }).expect(201);
    await request(app)
      .put('/api/v1/reviews/order')
      .set(as(admin.token))
      .send({ ids: [...admins].reverse() })
      .expect(200);
    const site = await request(app).get('/api/v1/reviews').expect(200);
    expect(site.body.data.map((r: { name: string }) => r.name)).toEqual(['Vikram P.', 'Anita S.']);
  });
});
