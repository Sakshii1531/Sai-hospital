import { createHmac, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';

import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { HomeCollectionBookingModel } from '../../src/modules/home-collection/booking.model.js';
import { slotService } from '../../src/modules/home-collection/slot.service.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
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
  await UserModel.create({
    name: `${role} ${email.split('@')[0]}`,
    email,
    role,
    passwordHash: await hashPassword('password123'),
  });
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
    return Response.json({
      id: `order_hc${n}`,
      amount: body.amount,
      currency: 'INR',
      receipt: body.receipt,
      status: 'created',
    });
  });
}

const signature = (orderId: string, paymentId: string) =>
  createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const patientDetails = {
  name: 'Ravi Kumar',
  phone: '+91 98765 43210',
  gender: 'male',
  dateOfBirth: '1985-04-12',
};
const address = {
  label: 'Home',
  houseNo: 'Flat 4B',
  street: 'MG Road',
  locality: 'Camp',
  city: 'Pune',
  pincode: PIN,
};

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
    cbc = await test({
      name: 'Complete blood count',
      code: 'CBC',
      price: 400,
      sampleType: 'Blood (EDTA)',
      homeCollection: true,
    });
    lipid = await test({
      name: 'Lipid profile',
      code: 'LIPID',
      price: 600,
      sampleType: 'Serum',
      fastingHours: 10,
      preparation: 'No fatty food the night before.',
      homeCollection: true,
    });
    xray = await test({
      name: 'Chest X-ray',
      code: 'XRAY',
      price: 500,
      category: 'Radiology',
      homeCollection: false,
    });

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
    expect(
      await UserModel.countDocuments({ email: { $nin: ['admin@example.com', 'patient@example.com'] } }),
    ).toBe(0);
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
    expect(quote.body.data.pricing).toEqual({
      subtotal: 1000,
      discount: 0,
      collectionCharge: 150,
      taxPercent: 5,
      tax: 58,
      total: 1208,
    });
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
    expect(
      (await request(app).get('/api/v1/home-collection/addresses').set(as(patient.token))).body.data,
    ).toHaveLength(1);

    const id = booking.id as string;
    // Paid but not yet approved: it waits for the admin, and no technician can be sent yet.
    const waiting = await request(app).get('/api/v1/home-collection/summary').set(as(admin.token));
    expect(waiting.body.data.attention).toMatchObject({ needs_approval: 1, unassigned: 0 });
    const tooEarly = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId });
    expect(tooEarly.status).toBe(400);
    expect(
      (await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(admin.token))).status,
    ).toBe(200);
    const options = await request(app)
      .get(`/api/v1/home-collection/bookings/${id}/technicians`)
      .set(as(admin.token));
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
    expect(
      (await techPost(id, 'status', { status: 'on_the_way', clientEventId: event })).body.data.status,
    ).toBe('on_the_way');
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
    expect(collected.body.data).toMatchObject({
      status: 'collected',
      paymentStatus: 'paid',
      paidAmount: 1208,
    });
    expect((await techPost(id, 'handover', {})).body.data.status).toBe('at_lab');

    const worklist = await request(app)
      .get(`/api/v1/home-collection/samples?bookingId=${id}`)
      .set(as(admin.token));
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
    expect(upload.body.data.samples.every((s: { status: string }) => s.status === 'report_generated')).toBe(
      true,
    );

    // Not visible to the patient until released.
    const before = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(before.body.data.reports).toHaveLength(0);

    const queue = await request(app).get('/api/v1/home-collection/reports').set(as(admin.token));
    expect(queue.body.data.map((q: { id: string }) => q.id)).toEqual([reportId]);
    await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/release`)
      .set(as(admin.token))
      .expect(200);

    const done = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(done.body.data.status).toBe('completed');
    expect(done.body.data.reports).toHaveLength(1);
    expect(done.body.data.timeline.map((t: { action: string }) => t.action)).toEqual(
      expect.arrayContaining([
        'created',
        'technician_assigned',
        'on_the_way',
        'reached',
        'collected',
        'report_approved',
      ]),
    );
    const link = await request(app)
      .get(`/api/v1/home-collection/bookings/${id}/reports/${reportId}/link`)
      .set(as(patient.token));
    expect(link.status).toBe(200);

    const inbox = await request(app).get('/api/v1/inbox').set(as(patient.token));
    expect(inbox.body.data.map((m: { event: string }) => m.event)).toEqual(
      expect.arrayContaining([
        'home_collection.booking_confirmed',
        'home_collection.booking_approved',
        'home_collection.technician_assigned',
        'home_collection.report_ready',
      ]),
    );

    const history = await request(app)
      .get(`/api/v1/home-collection/bookings/${id}/activity`)
      .set(as(admin.token));
    expect(history.body.data.find((a: { action: string }) => a.action === 'collected').actor.role).toBe(
      'admin',
    );
  });

  it('keeps roles to their own business', async () => {
    const id = (await book(patient.token)).body.data.id as string;
    const other = await account('patient', 'other@example.com');
    expect(
      (await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(other.token))).status,
    ).toBe(404);
    // Patients can't do admin work: assigning, recording the visit, the lab, reports.
    expect((await request(app).get('/api/v1/home-collection/bookings').set(as(patient.token))).status).toBe(
      403,
    );
    expect(
      (await request(app).post(`/api/v1/home-collection/bookings/${id}/approve`).set(as(patient.token)))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/home-collection/bookings/${id}/visit/status`)
          .set(as(patient.token))
          .send({ status: 'on_the_way', clientEventId: randomUUID() })
      ).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/home-collection/samples').set(as(patient.token))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/home-collection/reports').set(as(patient.token))).status).toBe(
      403,
    );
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
    await request(app)
      .get(`/api/v1/home-collection/slots?pincode=${PIN}&date=${date}`)
      .set(as(patient.token));
    expect((await HomeCollectionBookingModel.findById(id))!.status).toBe('expired');

    const orderId = checkout.body.data.razorpayOrderId as string;
    const verify = await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_late1',
        razorpaySignature: signature(orderId, 'pay_late1'),
      });
    expect(verify.status).toBe(200);
    const after = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(after.body.data).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('asks for a new time when a late payment finds the slot full, and tells the staff', async () => {
    const created = await book(patient.token, { paymentMode: 'online' });
    const id = created.body.data.id as string;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: id });
    await HomeCollectionBookingModel.updateOne({ _id: id }, { holdExpiresAt: new Date(Date.now() - 1000) });
    await request(app)
      .get(`/api/v1/home-collection/slots?pincode=${PIN}&date=${date}`)
      .set(as(patient.token));
    expect((await HomeCollectionBookingModel.findById(id))!.status).toBe('expired');

    // Someone else took the last place meanwhile.
    vi.spyOn(slotService, 'reserve').mockResolvedValueOnce(false);
    const orderId = checkout.body.data.razorpayOrderId as string;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_late2',
        razorpaySignature: signature(orderId, 'pay_late2'),
      })
      .expect(200);
    // Never two bookings in one place: paid, and waiting for a new time (or a full refund).
    const after = await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token));
    expect(after.body.data).toMatchObject({ status: 'reschedule_required', paymentStatus: 'paid' });
    const alert = await InboxModel.findOne({ event: 'staff.home_collection_slot_lost', userId: admin.id })
      .lean()
      .exec();
    expect(alert?.title).toBe('Late payment: home collection slot is full');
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
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_1',
        razorpaySignature: signature(orderId, 'pay_1'),
      })
      .expect(200);

    vi.restoreAllMocks();
    mockRazorpay({ refundFails: true });
    const cancelled = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/cancel`)
      .set(as(patient.token))
      .send({ reason: 'Plans changed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      refundedAmount: 1208,
    });

    const refunds = await request(app)
      .get('/api/v1/home-collection/refunds?status=failed')
      .set(as(admin.token));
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
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/approve`)
      .set(as(admin.token))
      .expect(200);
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

  it('cancels a booking still waiting for its payment when its day becomes a holiday', async () => {
    const id = (await book(patient.token, { paymentMode: 'online', date: daysAhead(2) })).body.data.id;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: id });
    const saved = await settings({ holidays: [{ date: daysAhead(2), reason: 'Festival' }] });
    expect(saved.body.data.bookingsNeedingReschedule).toBe(0);
    const get = async () =>
      (await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token))).body.data;
    expect(await get()).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reschedule`)
      .set(as(patient.token))
      .send({ date: daysAhead(3), slotStart: '09:00' })
      .expect(400);

    // A payment already on its way goes back.
    const orderId = checkout.body.data.razorpayOrderId as string;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_holiday',
        razorpaySignature: signature(orderId, 'pay_holiday'),
      })
      .expect(200);
    expect(await get()).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
  });

  /** Booked, approved, a technician assigned and at the door. */
  const atTheDoor = async (slotStart = '08:00') => {
    const booking = (await book(patient.token, { slotStart })).body.data;
    await request(app)
      .post(`/api/v1/home-collection/bookings/${booking.id}/approve`)
      .set(as(admin.token))
      .expect(200);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${booking.id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId })
      .expect(200);
    await techPost(booking.id, 'status', { status: 'reached' });
    return booking as { id: string; bookingNo: string; samples: Array<{ id: string }> };
  };

  it("asks for the patient's code before the samples are taken, when the hospital wants it", async () => {
    expect((await settings({ collectionOtp: true })).body.data.settings.collectionOtp).toBe(true);
    const booking = await atTheDoor();
    const mine = (
      await request(app).get(`/api/v1/home-collection/bookings/${booking.id}`).set(as(patient.token))
    ).body.data;
    expect(mine.collectionOtp).toMatch(/^\d{4}$/);
    // Staff (and the technician working from their screen) never see it, only that it is needed.
    const staff = (
      await request(app).get(`/api/v1/home-collection/bookings/${booking.id}`).set(as(admin.token))
    ).body.data;
    expect(staff).toMatchObject({ otpRequired: true });
    expect(staff.collectionOtp).toBeUndefined();

    const collect = (otp?: string) =>
      techPost(booking.id, 'collect', {
        identityVerified: true,
        preparationFollowed: true,
        samples: booking.samples.map((s) => ({ sampleId: s.id, collected: true, labelled: true })),
        ...(otp && { otp }),
      });
    expect((await collect()).body.error.message).toMatch(/4-digit code/);
    const wrong = mine.collectionOtp === '1111' ? '2222' : '1111';
    expect((await collect(wrong)).body.error.message).toMatch(/doesn't match/);
    expect((await collect(mine.collectionOtp)).body.data.status).toBe('collected');

    // Switched off: no code needed, and none shown.
    await settings({ collectionOtp: false });
    const other = await atTheDoor('09:00'); // one window per person
    const seen = (
      await request(app).get(`/api/v1/home-collection/bookings/${other.id}`).set(as(patient.token))
    ).body.data;
    expect(seen).toMatchObject({ otpRequired: false });
    expect(seen.collectionOtp).toBeUndefined();
  });

  it('lets a patient who missed the technician give the sample at the hospital lab instead', async () => {
    const booking = await atTheDoor();
    await HomeCollectionBookingModel.updateOne(
      { _id: booking.id },
      { paymentStatus: 'paid', paidAmount: 1208 },
    );
    await techPost(booking.id, 'fail', { reason: 'patient_unavailable' }).expect(200);
    const failed = (
      await request(app).get(`/api/v1/home-collection/bookings/${booking.id}`).set(as(patient.token))
    ).body.data;
    const today = hospitalToday();
    expect(failed.labVisitUntil > today).toBe(true); // the default 2 lab validity days

    const visitLab = (day: string, token = patient.token) =>
      request(app)
        .post(`/api/v1/home-collection/bookings/${booking.id}/visit-lab`)
        .set(as(token))
        .send({ date: day });
    expect((await visitLab(daysAhead(5))).status).toBe(400); // past the validity days
    const moved = await visitLab(today);
    expect(moved.status).toBe(200);
    expect(moved.body.data).toMatchObject({
      status: 'moved_to_lab',
      labOrder: { orderNo: expect.stringMatching(/^LAB-/) },
    });
    expect((await visitLab(today)).status).toBe(400); // once

    // A hospital lab order with the same tests, nothing more to pay, valid until the same day
    const order = (
      await request(app)
        .get(`/api/v1/diagnostics/orders/${moved.body.data.labOrder.id}`)
        .set(as(patient.token))
    ).body.data;
    expect(order).toMatchObject({
      status: 'ordered',
      date: today,
      total: 0,
      paymentStatus: 'paid',
      collectionWindow: 'fasting_morning', // the lipid profile needs fasting
      validUntil: failed.labVisitUntil,
      fromHomeCollection: { id: booking.id, bookingNo: booking.bookingNo },
      branch: { id: branchId },
    });
    expect(order.items.map((i: { code: string }) => i.code).sort()).toEqual(['CBC', 'LIPID']);
    // Its money is with the home booking: the hospital cancels it, not the patient
    await request(app)
      .post(`/api/v1/diagnostics/orders/${order.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(400);
    // It does, and the money goes back, less the fee for the technician's wasted trip (158 of 1208).
    await request(app)
      .patch(`/api/v1/diagnostics/orders/${order.id}/status`)
      .set(as(admin.token))
      .send({ status: 'cancelled', reason: 'Machine down' })
      .expect(200);
    const refunded = await HomeCollectionBookingModel.findById(booking.id).lean();
    expect(refunded!.refundedAmount).toBe(1050);

    // Not paid yet: paid for at the lab, and the home booking can't be paid any more (no paying twice)
    const unpaid = await atTheDoor('09:00');
    await techPost(unpaid.id, 'fail', { reason: 'patient_unavailable' }).expect(200);
    const movedUnpaid = (
      await request(app)
        .post(`/api/v1/home-collection/bookings/${unpaid.id}/visit-lab`)
        .set(as(patient.token))
        .send({ date: today })
        .expect(200)
    ).body.data;
    const labOrder = (
      await request(app).get(`/api/v1/diagnostics/orders/${movedUnpaid.labOrder.id}`).set(as(patient.token))
    ).body.data;
    expect(labOrder).toMatchObject({ paymentStatus: 'unpaid', total: expect.any(Number) });
    expect(labOrder.total).toBeGreaterThan(0);
    const pay = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: unpaid.id });
    expect(pay.status).toBe(400);
    expect(pay.body.error.message).toMatch(/pay for them at the lab/);
  });

  it('never charges the home-visit fee for a miss on our side, and keeps only that fee for one on theirs', async () => {
    // ₹1000 of tests + ₹150 visit charge + 5% tax = ₹1208; the visit fee with its tax is ₹158.
    const get = async (id: string) =>
      (await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token))).body.data;
    const paidFor = (id: string) =>
      HomeCollectionBookingModel.updateOne({ _id: id }, { paymentStatus: 'paid', paidAmount: 1208 });

    // The sample couldn't be drawn: moving to the lab gives the visit fee back, cancelling gives all
    const ours = await atTheDoor();
    await paidFor(ours.id);
    await techPost(ours.id, 'fail', { reason: 'collection_unsuccessful' }).expect(200);
    const failed = await get(ours.id);
    expect(failed).toMatchObject({ labVisitRefund: 158, cancelRefund: 1208, canReschedule: true });
    expect(failed.cancelFee).toBeUndefined();
    await request(app)
      .post(`/api/v1/home-collection/bookings/${ours.id}/visit-lab`)
      .set(as(patient.token))
      .send({ date: hospitalToday() })
      .expect(200);
    expect(await get(ours.id)).toMatchObject({ status: 'moved_to_lab', refundedAmount: 158 });

    // Not at home: one fee (the visit), the tests come back, and the patient sees it before confirming
    const theirs = await atTheDoor('09:00');
    await paidFor(theirs.id);
    await techPost(theirs.id, 'fail', { reason: 'patient_unavailable' }).expect(200);
    const missed = await get(theirs.id);
    expect(missed).toMatchObject({ cancelRefund: 1050, cancelFee: 158, cancelFeeReason: 'missed_visit' });
    expect(missed.labVisitRefund).toBeUndefined();
    await request(app)
      .post(`/api/v1/home-collection/bookings/${theirs.id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    expect(await get(theirs.id)).toMatchObject({ status: 'cancelled', refundedAmount: 1050 });
  });

  it('asks for a new sample when the lab rejects one', async () => {
    const booking = (await book(patient.token)).body.data;
    const id = booking.id as string;
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/approve`)
      .set(as(admin.token))
      .expect(200);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId });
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

    await request(app)
      .post(`/api/v1/home-collection/samples/${blood!.id}/status`)
      .set(as(admin.token))
      .send({ status: 'received' })
      .expect(200);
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
    const pending = moved.body.data.samples.filter(
      (s: { status: string }) => s.status === 'pending_collection',
    );
    expect(pending).toHaveLength(2);
    expect(pending.every((s: { attempt: number }) => s.attempt === 2)).toBe(true);
  });

  /** An online booking paid through the (mocked) gateway. */
  const paidOnline = async (slotStart = '08:00') => {
    const id = (await book(patient.token, { paymentMode: 'online', slotStart })).body.data.id as string;
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(as(patient.token))
      .send({ purpose: 'home_collection', referenceId: id })
      .expect(201);
    const orderId = checkout.body.data.razorpayOrderId as string;
    const paymentId = `pay_${randomUUID().slice(0, 8)}`;
    await request(app)
      .post('/api/v1/payments/verify')
      .set(as(patient.token))
      .send({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature(orderId, paymentId),
      })
      .expect(200);
    return id;
  };

  it("keeps a patient's saved addresses: add, change the default, remove", async () => {
    const path = '/api/v1/home-collection/addresses';
    const home = await request(app)
      .post(path)
      .set(as(patient.token))
      .send({ ...address, isDefault: true })
      .expect(201);
    expect(home.body.data).toMatchObject({
      id: expect.any(String),
      label: 'Home',
      houseNo: 'Flat 4B',
      pincode: PIN,
      isDefault: true,
      serviceable: true,
    });
    const office = await request(app)
      .post(path)
      .set(as(patient.token))
      .send({ ...address, label: 'Office', pincode: '560001' })
      .expect(201);
    expect(office.body.data).toMatchObject({ label: 'Office', isDefault: false, serviceable: false });

    const moved = await request(app)
      .patch(`${path}/${office.body.data.id}`)
      .set(as(patient.token))
      .send({ isDefault: true, pincode: PIN })
      .expect(200);
    expect(moved.body.data).toMatchObject({ id: office.body.data.id, isDefault: true, serviceable: true });
    const listed = (await request(app).get(path).set(as(patient.token)).expect(200)).body.data as {
      id: string;
      isDefault: boolean;
    }[];
    expect(listed.filter((a) => a.isDefault).map((a) => a.id)).toEqual([office.body.data.id]);

    await request(app).patch(`${path}/${home.body.data.id}`).set(as(patient.token)).send({}).expect(422);
    await request(app)
      .post(path)
      .set(as(patient.token))
      .send({ ...address, pincode: '12' })
      .expect(422);
    // Only their own.
    const other = await account('patient', 'other@example.com');
    await request(app)
      .patch(`${path}/${home.body.data.id}`)
      .set(as(other.token))
      .send({ label: 'Mine' })
      .expect(404);
    await request(app).delete(`${path}/${home.body.data.id}`).set(as(other.token)).expect(404);
    await request(app).post(path).set(as(admin.token)).send(address).expect(403);

    const removed = await request(app).delete(`${path}/${home.body.data.id}`).set(as(patient.token));
    expect(removed.status).toBe(204);
    expect((await request(app).get(path).set(as(patient.token))).body.data).toHaveLength(1);
  });

  it('lists bookings: the patient their own, the admin all with filters', async () => {
    const first = (await book(patient.token)).body.data;
    const other = await account('patient', 'other@example.com');
    await book(other.token, { slotStart: '09:00' });

    const mine = await request(app)
      .get('/api/v1/home-collection/bookings/mine')
      .set(as(patient.token))
      .expect(200);
    expect(mine.body.meta).toMatchObject({ page: 1, total: 1 });
    expect(mine.body.data[0]).toMatchObject({
      id: first.id,
      bookingNo: first.bookingNo,
      status: 'confirmed',
    });
    await request(app).get('/api/v1/home-collection/bookings/mine').set(as(admin.token)).expect(403);
    await request(app)
      .get('/api/v1/home-collection/bookings/mine?view=nope')
      .set(as(patient.token))
      .expect(422);

    const all = await request(app).get('/api/v1/home-collection/bookings').set(as(admin.token)).expect(200);
    expect(all.body.meta.total).toBe(2);
    const byPatient = await request(app)
      .get(`/api/v1/home-collection/bookings?patientId=${patient.id}&status=confirmed`)
      .set(as(admin.token))
      .expect(200);
    expect(byPatient.body.data.map((b: { id: string }) => b.id)).toEqual([first.id]);
    const search = await request(app)
      .get(`/api/v1/home-collection/bookings?search=${first.bookingNo}`)
      .set(as(admin.token))
      .expect(200);
    expect(search.body.meta.total).toBe(1);
    const approval = await request(app)
      .get('/api/v1/home-collection/bookings?attention=needs_approval')
      .set(as(admin.token))
      .expect(200);
    expect(approval.body.meta.total).toBe(2);
    await request(app).get('/api/v1/home-collection/bookings?status=nope').set(as(admin.token)).expect(422);
  });

  it('shows the settings and technicians to staff', async () => {
    const settings = await request(app)
      .get('/api/v1/home-collection/settings')
      .set(as(admin.token))
      .expect(200);
    expect(settings.body.data).toMatchObject({
      collectionCharge: 100,
      freeCollectionAbove: 5000,
      taxPercent: 5,
      slotCapacity: 2,
      areas: [
        {
          pincode: PIN,
          area: 'Camp',
          city: 'Pune',
          branchId,
          branchName: 'Main',
          extraCharge: 50,
          isActive: true,
        },
      ],
    });
    await request(app).get('/api/v1/home-collection/settings').set(as(patient.token)).expect(403);

    const list = await request(app)
      .get('/api/v1/home-collection/technicians')
      .set(as(admin.token))
      .expect(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0]).toMatchObject({
      id: tech.profileId,
      name: 'Suresh Patil',
      employeeCode: 'PHL-01',
      branch: { id: branchId, name: 'Main' },
      isActive: true,
    });
    expect(
      (await request(app).get('/api/v1/home-collection/technicians?search=nobody').set(as(admin.token))).body
        .meta.total,
    ).toBe(0);
    const one = await request(app)
      .get(`/api/v1/home-collection/technicians/${tech.profileId}`)
      .set(as(admin.token))
      .expect(200);
    expect(one.body.data).toMatchObject({ id: tech.profileId, phone: '+91 90000 00001', leaves: [] });
    expect(one.body.data.schedule).toHaveLength(7);
    await request(app)
      .get(`/api/v1/home-collection/technicians/${patient.id}`)
      .set(as(admin.token))
      .expect(404);
    await request(app).get('/api/v1/home-collection/technicians').set(as(patient.token)).expect(403);
  });

  it('lets a patient switch an unpaid online booking to paying at collection', async () => {
    const created = (await book(patient.token, { paymentMode: 'online' })).body.data;
    expect(created.status).toBe('pending_payment');
    const switched = await request(app)
      .post(`/api/v1/home-collection/bookings/${created.id}/pay-on-collection`)
      .set(as(patient.token))
      .expect(200);
    expect(switched.body.data).toMatchObject({
      id: created.id,
      status: 'confirmed',
      paymentMode: 'cash_on_collection',
      paymentStatus: 'unpaid',
    });
    // Once only, and only theirs.
    await request(app)
      .post(`/api/v1/home-collection/bookings/${created.id}/pay-on-collection`)
      .set(as(patient.token))
      .expect(409);
    const other = await account('patient', 'other@example.com');
    await request(app)
      .post(`/api/v1/home-collection/bookings/${created.id}/pay-on-collection`)
      .set(as(other.token))
      .expect(404);
  });

  it('declines a booking with a reason and refunds what was paid', async () => {
    const id = await paidOnline();
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reject`)
      .set(as(admin.token))
      .send({ reason: 'x' })
      .expect(422);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reject`)
      .set(as(patient.token))
      .send({ reason: 'No staff' })
      .expect(403);

    const rejected = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reject`)
      .set(as(admin.token))
      .send({ reason: 'No technician that day' })
      .expect(200);
    expect(rejected.body.data).toMatchObject({ id, status: 'rejected', refundedAmount: 1208 });
    const refunds = (
      await request(app).get(`/api/v1/home-collection/refunds?bookingId=${id}`).set(as(admin.token))
    ).body.data;
    expect(refunds).toEqual([expect.objectContaining({ amount: 1208, status: 'processed', bookingId: id })]);
    // Too late to decline twice.
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/reject`)
      .set(as(admin.token))
      .send({ reason: 'No technician that day' })
      .expect(400);
  });

  it('refunds part of a payment by hand, and records a failed refund paid outside the gateway', async () => {
    const id = await paidOnline();
    const partial = await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/refunds`)
      .set(as(admin.token))
      .send({ amount: 100, reason: 'Goodwill discount' })
      .expect(200);
    // The booking comes back with what has been refunded; the refund itself is on the refunds list.
    expect(partial.body.data).toMatchObject({
      id,
      status: 'confirmed',
      paymentStatus: 'partially_refunded',
      refundedAmount: 100,
    });
    const byHand = (
      await request(app).get(`/api/v1/home-collection/refunds?bookingId=${id}`).set(as(admin.token))
    ).body.data;
    expect(byHand).toEqual([
      expect.objectContaining({
        bookingId: id,
        amount: 100,
        reason: 'Goodwill discount',
        status: 'processed',
        provider: 'razorpay',
        refundNo: expect.any(String),
      }),
    ]);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/refunds`)
      .set(as(admin.token))
      .send({ amount: 0, reason: 'Zero' })
      .expect(422);

    vi.restoreAllMocks();
    mockRazorpay({ refundFails: true });
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/cancel`)
      .set(as(patient.token))
      .send({})
      .expect(200);
    const failed = (
      await request(app).get('/api/v1/home-collection/refunds?status=failed').set(as(admin.token))
    ).body.data;
    expect(failed).toHaveLength(1);

    await request(app)
      .post(`/api/v1/home-collection/refunds/${failed[0].id}/processed`)
      .set(as(admin.token))
      .send({ reference: 'x' })
      .expect(422);
    const done = await request(app)
      .post(`/api/v1/home-collection/refunds/${failed[0].id}/processed`)
      .set(as(admin.token))
      .send({ reference: 'NEFT UTR 1234567' })
      .expect(200);
    expect(done.body.data).toMatchObject({
      id: failed[0].id,
      status: 'processed',
      reference: 'NEFT UTR 1234567',
      processedAt: expect.any(String),
    });
    expect(done.body.data.failureReason).toBeUndefined();
    await request(app)
      .post(`/api/v1/home-collection/refunds/${failed[0].id}/processed`)
      .set(as(admin.token))
      .send({ reference: 'NEFT UTR 1234567' })
      .expect(400);
    const booking = (await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token)))
      .body.data;
    expect(booking).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded' });
  });

  it('tells the patient when the technician is running late', async () => {
    const booking = (await book(patient.token)).body.data;
    const id = booking.id as string;
    // Not before a technician is on it.
    await techPost(id, 'delay', { etaMinutes: 20 }).expect(409);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/approve`)
      .set(as(admin.token))
      .expect(200);
    await request(app)
      .post(`/api/v1/home-collection/bookings/${id}/assign`)
      .set(as(admin.token))
      .send({ technicianId: tech.profileId })
      .expect(200);

    await techPost(id, 'delay', { etaMinutes: 2 }).expect(422);
    const late = await techPost(id, 'delay', { etaMinutes: 20, note: 'Traffic' }).expect(200);
    expect(late.body.data).toMatchObject({
      id,
      status: 'assigned',
      delay: { etaMinutes: 20, note: 'Traffic', at: expect.any(String) },
    });

    const seen = (await request(app).get(`/api/v1/home-collection/bookings/${id}`).set(as(patient.token)))
      .body.data;
    expect(seen.delay).toMatchObject({ etaMinutes: 20, note: 'Traffic' });
    const inbox = (await request(app).get('/api/v1/inbox').set(as(patient.token))).body.data;
    expect(inbox.map((m: { event: string }) => m.event)).toContain('home_collection.technician_delayed');
  });

  it('sends a report back to the lab instead of releasing it', async () => {
    const booking = await atTheDoor();
    await techPost(booking.id, 'collect', {
      identityVerified: true,
      preparationFollowed: true,
      samples: booking.samples.map((s) => ({ sampleId: s.id, collected: true, labelled: true })),
    }).expect(200);
    await techPost(booking.id, 'handover', {}).expect(200);
    for (const s of booking.samples) {
      for (const status of ['received', 'processing', 'processing_completed']) {
        await request(app)
          .post(`/api/v1/home-collection/samples/${s.id}/status`)
          .set(as(admin.token))
          .send({ status })
          .expect(200);
      }
    }
    const upload = await request(app)
      .post(`/api/v1/home-collection/bookings/${booking.id}/reports`)
      .set(as(admin.token))
      .field('testIds', `${cbc},${lipid}`)
      .attach('file', PDF, 'report.pdf')
      .expect(201);
    const reportId = upload.body.data.reports[0].id as string;

    await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/reject`)
      .set(as(admin.token))
      .send({ note: 'no' })
      .expect(422);
    await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/reject`)
      .set(as(patient.token))
      .send({ note: 'Wrong patient name' })
      .expect(403);
    const rejected = await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/reject`)
      .set(as(admin.token))
      .send({ note: 'Wrong patient name' })
      .expect(200);
    expect(rejected.body.data).toMatchObject({
      id: reportId,
      status: 'rejected',
      rejectionNote: 'Wrong patient name',
      fileName: 'report.pdf',
      mimeType: 'application/pdf',
    });
    // Off the release queue, never shown to the patient, and not released afterwards.
    expect(
      (await request(app).get('/api/v1/home-collection/reports').set(as(admin.token))).body.data,
    ).toEqual([]);
    await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/release`)
      .set(as(admin.token))
      .expect(409);
    await request(app)
      .post(`/api/v1/home-collection/reports/${reportId}/reject`)
      .set(as(admin.token))
      .send({ note: 'Again please' })
      .expect(409);
    const seen = (
      await request(app).get(`/api/v1/home-collection/bookings/${booking.id}`).set(as(patient.token))
    ).body.data;
    expect(seen.reports).toEqual([]);
  });
});
