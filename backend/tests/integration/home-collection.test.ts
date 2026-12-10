import { createHmac, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { HomeCollectionBookingModel } from '../../src/modules/home-collection/booking.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const PDF = Buffer.from('%PDF-1.4\n% test report\n');
const KEY_SECRET = 'test-razorpay-secret';
const PIN = '411001';

async function login(email: string) {
  const res = await signIn(app, email);
  return { token: res.body.data.accessToken as string, id: res.body.data.user.id as string };
}

async function account(role: 'admin' | 'patient', email: string) {
  await UserModel.create({ name: `${role} ${email.split('@')[0]}`, email, role, passwordHash: await hashPassword('password123') });
  return login(email);
}

const daysAhead = (n: number) => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Razorpay faked: orders for any amount; refunds succeed unless told otherwise. */
function mockRazorpay({ refundFails = false } = {}) {
  let n = 0;
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body)) as { amount: number; receipt?: string };
    n += 1;
    if (String(url).includes('/refund')) {
      if (refundFails) return new Response('{"error":"down"}', { status: 502 });
      return Response.json({ id: `rfnd_${n}`, status: 'processed', amount: body.amount });
    }
    return Response.json({ id: `order_hc${n}`, amount: body.amount, currency: 'INR', receipt: body.receipt, status: 'created' });
  });
}

const signature = (orderId: string, paymentId: string) =>
  createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const patientDetails = { name: 'Ravi Kumar', phone: '+91 98765 43210', gender: 'male', dateOfBirth: '1985-04-12' };
const address = { label: 'Home', houseNo: 'Flat 4B', street: 'MG Road', locality: 'Camp', city: 'Pune', pincode: PIN };

describe('home sample collection', () => {
  let admin: { token: string; id: string };
  let patient: { token: string; id: string };
  let tech: { profileId: string };
  let branchId: string;
  let cbc: string;
  let lipid: string;
  let xray: string;
  const date = daysAhead(1);

  const book = (token: string, extra: Record<string, unknown> = {}) =>
    request(app)
      .post('/api/v1/home-collection/bookings')
      .set(as(token))
      .send({
        idempotencyKey: randomUUID(),
        testIds: [cbc, lipid],
        patientDetails,
        address,
        date,
        slotStart: '08:00',
        paymentMode: 'cash_on_collection',
        preparationAcknowledged: true,
        ...extra,
      });

  const settings = (body: Record<string, unknown>) =>
    request(app).patch('/api/v1/home-collection/settings').set(as(admin.token)).send(body);

  /** The admin records the visit as the technician reports it. */
  const techPost = (id: string, action: string, body: Record<string, unknown>) =>
    request(app)
      .post(`/api/v1/home-collection/bookings/${id}/visit/${action}`)
      .set(as(admin.token))
      .send({ clientEventId: randomUUID(), ...body });

  beforeEach(async () => {
    admin = await account('admin', 'admin@example.com');
    patient = await account('patient', 'patient@example.com');
    mockRazorpay();
    branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin.token))
        .send({ name: 'Main', code: 'MAIN', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
    ).body.data.id;
    const test = async (body: Record<string, unknown>) =>
      (
        await request(app)
          .post('/api/v1/diagnostics/tests')
          .set(as(admin.token))
          .send({ category: 'Pathology', turnaroundHours: 12, branchIds: [branchId], ...body })
      ).body.data.id as string;
    cbc = await test({ name: 'Complete blood count', code: 'CBC', price: 400, sampleType: 'Blood (EDTA)', homeCollection: true });
    lipid = await test({
      name: 'Lipid profile',
      code: 'LIPID',
      price: 600,
      sampleType: 'Serum',
      fastingHours: 10,
      preparation: 'No fatty food the night before.',
      homeCollection: true,
    });
    xray = await test({ name: 'Chest X-ray', code: 'XRAY', price: 500, category: 'Radiology', homeCollection: false });

    expect(
      (
        await settings({
          areas: [{ pincode: PIN, area: 'Camp', city: 'Pune', branchId, extraCharge: 50, isActive: true }],
          collectionCharge: 100,
          freeCollectionAbove: 5000,
          taxPercent: 5,
          slotCapacity: 2,
        })
      ).status,
    ).toBe(200);

    const created = await request(app)
      .post('/api/v1/home-collection/technicians')
      .set(as(admin.token))
      .send({
        name: 'Suresh Patil',
        phone: '+91 90000 00001',
        employeeCode: 'PHL-01',
        branchId,
        schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '20:00' })),
      });
    expect(created.status).toBe(201);
    tech = { profileId: created.body.data.id };
    // Technicians are staff records only: no sign-in is created for them.
    expect(await UserModel.countDocuments({ email: { $nin: ['admin@example.com', 'patient@example.com'] } })).toBe(0);
  });

  afterEach(() => vi.restoreAllMocks());
  afterAll(() => rm('tests/.uploads', { recursive: true, force: true }));

  it('checks the area and the tests before booking', async () => {
    const out = await request(app).get('/api/v1/home-collection/serviceability?pincode=560001');
    expect(out.body.data).toMatchObject({ serviceable: false });
    const inArea = await request(app).get(`/api/v1/home-collection/serviceability?pincode=${PIN}`);
    expect(inArea.body.data).toMatchObject({ serviceable: true, area: 'Camp', collectionCharge: 150 });

    const quote = await request(app)
      .post('/api/v1/home-collection/quote')
      .set(as(patient.token))
      .send({ testIds: [cbc, lipid], pincode: PIN });
    expect(quote.status).toBe(200);
    // 1000 tests + 150 visit = 1150, +5% tax = 58 (rounded) → 1208
    expect(quote.body.data.pricing).toEqual({ subtotal: 1000, discount: 0, collectionCharge: 150, taxPercent: 5, tax: 58, total: 1208 });
    expect(quote.body.data.fastingHours).toBe(10);

    const noHome = await book(patient.token, { testIds: [cbc, xray] });
    expect(noHome.status).toBe(400);
    expect(noHome.body.error.message).toMatch(/Chest X-ray/);

    const farAway = await book(patient.token, { address: { ...address, pincode: '560001' } });
    expect(farAway.status).toBe(400);
    expect(farAway.body.error.message).toMatch(/560001/);

    const unacknowledged = await book(patient.token, { preparationAcknowledged: false });
    expect(unacknowledged.status).toBe(422);
  });

  it('runs a booking from request to approved report', async () => {
    const key = randomUUID();
    const first = await book(patient.token, { idempotencyKey: key, saveAddress: true });
    expect(first.status).toBe(201);
    const booking = first.body.data;
    expect(booking).toMatchObject({ status: 'confirmed', paymentStatus: 'unpaid', pricing: { total: 1208 } });
    expect(booking.samples).toHaveLength(2); // EDTA blood and serum: two containers

    // A retried request returns the same booking, not a second one.
    const again = await book(patient.token, { idempotencyKey: key });
    expect(again.body.data.id).toBe(booking.id);
    expect(await HomeCollectionBookingModel.countDocuments()).toBe(1);
    expect((await request(app).get('/api/v1/home-collection/addresses').set(as(patient.token))).body.data).toHaveLength(1);

    const id = booking.id as string;
    // Paid but not yet approved: it waits for the admin, and no technician can be sent yet.
    const waiting = await request(app).get('/api/v1/home-collection/summary').set(as(admin.token));
    expect(waiting.body.data.attention).toMatchObject({ needs_approval: 1, unassigned: 0 });
    const tooEarly = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId });
    expect(tooEarly.status).toBe(400);
    expect((await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(admin.token))).status).toBe(200);
    const options = await request(app).get(`/api/v1/home-collection/bookings/${id}/technicians`).set(as(admin.token));
    expect(options.body.data[0]).toMatchObject({ id: tech.profileId, available: true });
    const assigned = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId });
    expect(assigned.body.data).toMatchObject({ status: 'assigned', technician: { name: 'Suresh Patil' } });

    // The patient sees who is coming.
    const seen = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(seen.body.data.technician).toMatchObject({ name: 'Suresh Patil', phone: '+91 90000 00001' });

    // A retried update is applied once.
    const event = randomUUID();
    expect((await techPost(id, 'status', { status: 'on_the_way', clientEventId: event })).body.data.status).toBe('on_the_way');
    expect((await techPost(id, 'status', { status: 'on_the_way', clientEventId: event })).status).toBe(200);
    await techPost(id, 'status', { status: 'reached' });
    // A stale "on the way" arriving after "reached" changes nothing.
    expect((await techPost(id, 'status', { status: 'on_the_way' })).body.data.status).toBe('reached');

    const samples = booking.samples as Array<{ id: string }>;
    const noFast = await techPost(id, 'collect', {
      identityVerified: true,
      preparationFollowed: false,
      samples: samples.map((s) => ({ sampleId: s.id, collected: true, labelled: true })),
    });
    expect(noFast.status).toBe(400); // lipid profile needs fasting

    const collected = await techPost(id, 'collect', {
      identityVerified: true,
      idProofType: 'aadhaar',
      preparationFollowed: true,
      samples: samples.map((s) => ({ sampleId: s.id, collected: true, labelled: true })),
      payment: { method: 'cash' },
    });
    expect(collected.status).toBe(200);
    expect(collected.body.data).toMatchObject({ status: 'collected', paymentStatus: 'paid', paidAmount: 1208 });
    expect((await techPost(id, 'handover', {})).body.data.status).toBe('at_lab');

    const worklist = await request(app).get(`/api/v1/home-collection/samples?bookingId=${id}`).set(as(admin.token));
    expect(worklist.body.data).toHaveLength(2);

    for (const s of samples) {
      for (const status of ['received', 'processing', 'processing_completed']) {
        const res = await request(app)
          .post(`/api/v1/home-collection/samples/${s.id}/status`)
          .set(as(admin.token))
          .send({ status });
        expect(res.status).toBe(200);
      }
    }
    const upload = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reports`)
      .set(as(admin.token))
      .field('testIds', `${cbc},${lipid}`)
      .attach('file', PDF, 'report.pdf');
    expect(upload.status).toBe(201);
    const reportId = upload.body.data.reports[0].id as string;
    expect(upload.body.data.samples.every((s: { status: string }) => s.status === 'report_generated')).toBe(true);

    // Not visible to the patient until released.
    const before = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(before.body.data.reports).toHaveLength(0);

    const queue = await request(app).get('/api/v1/home-collection/reports').set(as(admin.token));
    expect(queue.body.data.map((q: { id: string }) => q.id)).toEqual([reportId]);
    await request(app).post(`/api/v1/home-collection/reports/${reportId}/release`).set(as(admin.token)).expect(200);

    const done = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(done.body.data.status).toBe('completed');
    expect(done.body.data.reports).toHaveLength(1);
    expect(done.body.data.timeline.map((t: { action: string }) => t.action)).toEqual(
      expect.arrayContaining(['created', 'technician_assigned', 'on_the_way', 'reached', 'collected', 'report_approved']),
    );
    const link = await request(app)
      .get(`/api/v1/home-collection/bookings/${id}/reports/${reportId}/link`)
      .set(as(patient.token));
    expect(link.status).toBe(200);

    const inbox = await request(app).get('/api/v1/inbox').set(as(patient.token));
    expect(inbox.body.data.map((m: { event: string }) => m.event)).toEqual(
      expect.arrayContaining(['home_collection.booking_confirmed', 'home_collection.booking_approved', 'home_collection.technician_assigned', 'home_collection.report_ready']),
    );

    const history = await request(app).get(`/api/v1/home-collection/bookings/${id}/activity`).set(as(admin.token));
    expect(history.body.data.find((a: { action: string }) => a.action === 'collected').actor.role).toBe('admin');
  });

  it('keeps roles to their own business', async () => {
    const id = (await book(patient.token)).body.data.id as string;
    const other = await account('patient', 'other@example.com');
    expect((await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(other.token))).status).toBe(404);
    // Patients can't do admin work: assigning, recording the visit, the lab, reports.
    expect((await request(app).get('/api/v1/home-collection/bookings').set(as(patient.token))).status).toBe(403);
    expect((await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(patient.token))).status).toBe(403);
    expect(
      (await request(app).post(`/api/v1/home-collection/bookings/${id}/visit/status`).set(as(patient.token)).send({ status: 'on_the_way', clientEventId: randomUUID() })).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/home-collection/samples').set(as(patient.token))).status).toBe(403);
    expect((await request(app).get('/api/v1/home-collection/reports').set(as(patient.token))).status).toBe(403);
  });

  it('never overfills a window, even with simultaneous requests', async () => {
    await settings({ slotCapacity: 1 });
    const others = await Promise.all(['a', 'b', 'c', 'd'].map((n) => account('patient', `${n}@example.com`)));
    const results = await Promise.all(others.map((p) => book(p.token)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);

    const slots = await request(app)
      .get(`/api/v1/home-collection/slots?pincode=${PIN}&date=${date}`)
      .set(as(patient.token));
    expect(slots.body.data.slots.find((s: { start: string }) => s.start === '08:00')).toMatchObject({
      available: 0,
      bookable: false,
      reason: 'Fully booked',
    });
  });

  it('stops the same person booking one window twice', async () => {
    expect((await book(patient.token)).status).toBe(201);
    const twice = await book(patient.token);
    expect(twice.status).toBe(409);
    expect(twice.body.error.message).toMatch(/already/);
  });

  it('releases unpaid online bookings and honours a payment that arrives late', async () => {
    const created = await book(patient.token, { paymentMode: 'online' });
    expect(created.body.data.status).toBe('pending_payment');
    const id = created.body.data.id as string;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: id });
    expect(checkout.status).toBe(201);

    // The hold runs out before the money arrives.
    await HomeCollectionBookingModel.updateOne({ _id: id }, { holdExpiresAt: new Date(Date.now() - 1000) });
    await request(app).get(`/api/v1/home-collection/slots?pincode=${PIN}&date=${date}`).set(as(patient.token));
    expect((await HomeCollectionBookingModel.findById(id))!.status).toBe('expired');

    const orderId = checkout.body.data.razorpayOrderId as string;
    const verify = await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({ razorpayOrderId: orderId, razorpayPaymentId: 'pay_late1', razorpaySignature: signature(orderId, 'pay_late1') });
    expect(verify.status).toBe(200);
    const after = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(after.body.data).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('refunds by policy on cancellation, and records refunds that fail', async () => {
    const id = (await book(patient.token, { paymentMode: 'online' })).body.data.id as string;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: id });
    const orderId = checkout.body.data.razorpayOrderId as string;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({ razorpayOrderId: orderId, razorpayPaymentId: 'pay_1', razorpaySignature: signature(orderId, 'pay_1') })
      .expect(200);

    vi.restoreAllMocks();
    mockRazorpay({ refundFails: true });
    const cancelled = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/cancel`)
      .set(as(patient.token))
      .send({ reason: 'Plans changed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundedAmount: 1208 });

    const refunds = await request(app).get('/api/v1/home-collection/refunds?status=failed').set(as(admin.token));
    expect(refunds.body.data).toHaveLength(1);

    vi.restoreAllMocks();
    mockRazorpay();
    const retried = await request(app)
      .post(`/api/v1/home-collection/refunds/${refunds.body.data[0].id}/retry`)
      .set(as(admin.token));
    expect(retried.body.data.status).toBe('processed');
    const after = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(after.body.data.paymentStatus).toBe('refunded');

    // Nothing more can be refunded than was paid.
    const extra = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/refunds`)
      .set(as(admin.token))
      .send({ amount: 1, reason: 'Again' });
    expect(extra.status).toBe(400);
  });

  it('handles failed visits, technician leave and new holidays', async () => {
    const id = (await book(patient.token)).body.data.id as string;
    await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(admin.token)).expect(200);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId })
      .expect(200);

    // The technician goes on leave that day: the booking needs someone else.
    const leave = await request(app)
      .patch(`/api/v1/home-collection/technicians/${tech.profileId}`)
      .set(as(admin.token))
      .send({ leaves: [{ date, reason: 'Sick' }] });
    expect(leave.body.data.unassignedBookings).toBe(1);
    expect((await HomeCollectionBookingModel.findById(id))!.status).toBe('approved');
    await request(app)
      .patch(`/api/v1/home-collection/technicians/${tech.profileId}`)
      .set(as(admin.token))
      .send({ leaves: [] })
      .expect(200);

    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId })
      .expect(200);
    await techPost(id, 'status', { status: 'reached' });
    const failed = await techPost(id, 'fail', { reason: 'patient_unavailable', note: 'Door locked' });
    expect(failed.body.data.status).toBe('collection_failed');

    // The patient picks a new time; it becomes a second visit.
    const moved = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reschedule`)
      .set(as(patient.token))
      .send({ date: daysAhead(2), slotStart: '09:00' });
    expect(moved.status).toBe(200);
    expect(moved.body.data).toMatchObject({ status: 'approved', visit: 2, date: daysAhead(2) });

    // That day becomes a holiday.
    const saved = await settings({ holidays: [{ date: daysAhead(2), reason: 'Festival' }] });
    expect(saved.body.data.bookingsNeedingReschedule).toBe(1);
    const after = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(after.body.data).toMatchObject({ status: 'reschedule_required', canReschedule: true });
    const holidaySlots = await request(app)
      .get(`/api/v1/home-collection/slots?pincode=${PIN}&date=${daysAhead(2)}`)
      .set(as(patient.token));
    expect(holidaySlots.body.data.closedReason).toMatch(/Festival/);
  });

  it('asks for a new sample when the lab rejects one', async () => {
    const booking = (await book(patient.token)).body.data;
    const id = booking.id as string;
    await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(admin.token)).expect(200);
    await request(app).post(`/api/v1/home-collection/bookings/${id}/assign`).set(as(admin.token)).send({ technicianId: tech.profileId });
    await techPost(id, 'status', { status: 'reached' });
    // Only the blood sample is taken: partial collection.
    const [blood, serum] = booking.samples as Array<{ id: string }>;
    const partial = await techPost(id, 'collect', {
      identityVerified: true,
      preparationFollowed: true,
      samples: [
        { sampleId: blood!.id, collected: true, labelled: true },
        { sampleId: serum!.id, collected: false, reason: 'Vein collapsed' },
      ],
    });
    expect(partial.body.data.status).toBe('partially_collected');
    expect((await techPost(id, 'handover', {})).body.data.status).toBe('recollection_required');

    await request(app).post(`/api/v1/home-collection/samples/${blood!.id}/status`).set(as(admin.token)).send({ status: 'received' }).expect(200);
    const rejected = await request(app)
      .post(`/api/v1/home-collection/samples/${blood!.id}/reject`)
      .set(as(admin.token))
      .send({ reason: 'insufficient', recollect: true });
    expect(rejected.status).toBe(200);

    // A new visit collects fresh containers for both.
    const moved = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reschedule`)
      .set(as(admin.token))
      .send({ date: daysAhead(2), slotStart: '09:00', reason: 'Recollection' });
    expect(moved.body.data.visit).toBe(2);
    const pending = moved.body.data.samples.filter((s: { status: string }) => s.status === 'pending_collection');
    expect(pending).toHaveLength(2);
    expect(pending.every((s: { attempt: number }) => s.attempt === 2)).toBe(true);
  });
});
