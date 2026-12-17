import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { MembershipModel } from '../../src/modules/memberships/membership.model.js';
import { membershipService } from '../../src/modules/memberships/membership.service.js';
import { PaymentModel } from '../../src/modules/payments/payment.model.js';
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
const MEMBER_NO = /^MEM-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;

const tomorrow = () => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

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

const events = async (userId: string, event: string) => InboxModel.find({ userId, event }).lean().exec();

describe('memberships', () => {
  let admin: string;
  let patient: { token: string; id: string };
  let doctorId: string;
  let gold: string;
  let silver: string;
  const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };

  beforeEach(async () => {
    // Online payments through the built-in test gateway.
    env.RAZORPAY_KEY_ID = undefined;
    env.RAZORPAY_KEY_SECRET = undefined;
    admin = (await tokenFor('admin')).token;
    patient = await tokenFor('patient');

    const branch = await request(app)
      .post('/api/v1/branches')
      .set(as(admin))
      .send({ name: 'Main', code: 'main', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
      .expect(201);
    const department = await request(app)
      .post('/api/v1/departments')
      .set(as(admin))
      .send({ name: 'General Medicine' })
      .expect(201);
    doctorId = (
      await request(app)
        .post('/api/v1/doctors')
        .set(as(admin))
        .send({
          name: 'Dr. Rao',
          branchId: branch.body.data.id,
          departmentId: department.body.data.id,
          qualification: 'MBBS',
          experienceYears: 10,
          consultationFee: 500,
          slotMinutes: 15,
          schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
        })
        .expect(201)
    ).body.data.id;

    // Two tiers with different benefits and values
    const plan = (body: object) =>
      request(app).post('/api/v1/memberships/plans').set(as(admin)).send(body).expect(201);
    gold = (
      await plan({
        name: 'Gold',
        price: 1999,
        validityDays: 365,
        benefits: [
          { key: 'consultation_discount', type: 'percent', value: 20 },
          { key: 'free_consultations', value: 1 },
          { key: 'free_health_checkups', value: 1 },
        ],
      })
    ).body.data.id;
    silver = (
      await plan({
        name: 'Silver',
        price: 999,
        validityDays: 180,
        benefits: [
          { key: 'consultation_discount', type: 'flat', value: 50 },
          { key: 'diagnostics_discount', type: 'percent', value: 10 },
        ],
      })
    ).body.data.id;
  });

  afterEach(() => {
    env.RAZORPAY_KEY_ID = keys.id;
    env.RAZORPAY_KEY_SECRET = keys.secret;
  });

  const purchase = (planId: string, token = patient.token) =>
    request(app).post('/api/v1/memberships/purchase').set(as(token)).send({ planId });
  const checkout = async (membershipId: string, token = patient.token) =>
    (
      await request(app)
        .post('/api/v1/payments/checkout')
        .set(as(token))
        .send({ purpose: 'membership', referenceId: membershipId })
        .expect(201)
    ).body.data.paymentId as string;
  const complete = (paymentId: string, token = patient.token) =>
    request(app)
      .post(`/api/v1/payments/mock/${paymentId}/complete`)
      .set(as(token))
      .send({ outcome: 'success' })
      .expect(200);
  const buyOnline = async (planId: string, token = patient.token) => {
    const id = (await purchase(planId, token).expect(201)).body.data.id as string;
    await complete(await checkout(id, token), token);
    return id;
  };
  const sell = (planId: string, patientId = patient.id) =>
    request(app).post('/api/v1/memberships').set(as(admin)).send({ patientId, planId, method: 'cash' });
  const mine = async (token = patient.token) =>
    (await request(app).get('/api/v1/memberships/mine').set(as(token)).expect(200)).body.data as Array<
      Record<string, unknown>
    >;
  const book = (time: string) =>
    request(app)
      .post('/api/v1/appointments')
      .set(as(patient.token))
      .send({ doctorId, date: tomorrow(), time })
      .expect(201);

  it('issues a member ID, keeps the benefits bought, and queues an early renewal after the current end', async () => {
    // A retry drops the earlier unpaid attempt
    const first = (await purchase(gold).expect(201)).body.data;
    expect(first.memberNo).toBeUndefined();
    const goldId = await buyOnline(gold);
    expect((await MembershipModel.findById(first.id).lean())?.status).toBe('cancelled');

    const [active] = await mine();
    expect(active).toMatchObject({ id: goldId, status: 'active', plan: { name: 'Gold' } });
    expect(active!.memberNo).toMatch(MEMBER_NO);
    const confirmation = await events(patient.id, 'membership.activated');
    expect(confirmation).toHaveLength(1);
    expect(confirmation[0]!.body).toContain(active!.memberNo as string);

    // Editing or switching off the plan never changes what a member bought
    await request(app)
      .patch(`/api/v1/memberships/plans/${gold}`)
      .set(as(admin))
      .send({ benefits: [{ key: 'consultation_discount', type: 'percent', value: 50 }], isActive: false })
      .expect(200);
    expect((await mine())[0]!.benefits).toEqual([
      { key: 'consultation_discount', type: 'percent', value: 20 },
      { key: 'free_consultations', value: 1 },
      { key: 'free_health_checkups', value: 1 },
    ]);
    await purchase(gold).expect(404); // a switched-off plan can't be bought

    // Renewing early (another tier, too): starts when Gold ends, with the same member ID
    const silverId = await buyOnline(silver);
    const list = await mine();
    const renewal = list.find((m) => m.id === silverId)!;
    expect(renewal).toMatchObject({
      status: 'upcoming',
      memberNo: active!.memberNo,
      renewalOf: goldId,
      startsAt: active!.endsAt,
    });
    expect(new Date(renewal.endsAt as string).getTime() - new Date(active!.endsAt as string).getTime()).toBe(
      180 * DAY,
    );
    expect(await events(patient.id, 'membership.renewed')).toHaveLength(1);

    // One renewal can wait at a time
    await purchase(silver).expect(409);

    // Gold still applies until it ends: its free consultation first, then 20% off
    expect((await book('09:00')).body.data).toMatchObject({ fee: 0, freeConsultation: true });
    expect((await book('09:15')).body.data).toMatchObject({ discount: 100, fee: 400 });
  });

  it('reminds before expiry, then expires the membership and stops its benefits', async () => {
    const goldId = (await sell(gold).expect(201)).body.data.id as string;
    expect((await sell(silver).expect(201)).body.data.status).toBe('upcoming');
    // The second patient has not renewed; the first has (no reminder for them)
    const other = await tokenFor('patient', 'other@example.com');
    const otherGold = (await sell(gold, other.id).expect(201)).body.data.id as string;

    const now = Date.now();
    await MembershipModel.updateMany(
      { _id: { $in: [goldId, otherGold] } },
      { endsAt: new Date(now + 3 * DAY) },
    );
    await MembershipModel.updateOne(
      { _id: { $ne: goldId }, patientId: patient.id },
      {
        startsAt: new Date(now + 3 * DAY),
        endsAt: new Date(now + 183 * DAY),
      },
    );

    await membershipService.sweep();
    await membershipService.sweep(); // once only
    expect(await events(other.id, 'membership.expiring')).toHaveLength(1);
    expect(await events(patient.id, 'membership.expiring')).toHaveLength(0);

    // Past its end
    await MembershipModel.updateOne({ _id: otherGold }, { endsAt: new Date(now - 1000) });
    expect((await membershipService.sweep()).expired).toBe(1);
    expect((await MembershipModel.findById(otherGold).lean())?.status).toBe('expired');
    expect(await events(other.id, 'membership.expired')).toHaveLength(1);
    expect((await mine(other.token))[0]).toMatchObject({ status: 'expired' });

    // Its benefits no longer apply: full fee
    const visit = await request(app)
      .post('/api/v1/appointments')
      .set(as(other.token))
      .send({ doctorId, date: tomorrow(), time: '10:00' })
      .expect(201);
    expect(visit.body.data).toMatchObject({ fee: 500, discount: 0 });
  });

  it('shows the benefits used, then cancels with the refund staff choose', async () => {
    const goldId = await buyOnline(gold);
    await book('09:00'); // free: ₹500 waived
    const discounted = (await book('09:15')).body.data.id as string; // 20% off: ₹100
    // Not used until paid: an unpaid app booking only holds its slot
    expect(
      (await request(app).get(`/api/v1/memberships/${goldId}`).set(as(admin))).body.data.totalSaved,
    ).toBe(500);
    const visitPayment = (
      await request(app)
        .post('/api/v1/payments/checkout')
        .set(as(patient.token))
        .send({ purpose: 'appointment', referenceId: discounted })
        .expect(201)
    ).body.data.paymentId as string;
    await complete(visitPayment);

    const details = await request(app).get(`/api/v1/memberships/${goldId}`).set(as(admin)).expect(200);
    expect(details.body.data).toMatchObject({
      freeConsultationsUsed: 1,
      freeCheckupsUsed: 0,
      totalSaved: 600,
      refundable: 1999,
      suggestedRefund: 1399,
      usage: [{ count: 2, saved: 600 }],
    });
    await request(app).get(`/api/v1/memberships/${goldId}`).set(as(patient.token)).expect(403);

    const cancel = (body: object) =>
      request(app).post(`/api/v1/memberships/${goldId}/cancel`).set(as(admin)).send(body);
    await cancel({ reason: 'Moving abroad', refundAmount: 2500 }).expect(400);
    const cancelled = await cancel({ reason: 'Moving abroad', refundAmount: 1399 }).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', refundAmount: 1399 });
    await cancel({ reason: 'Again', refundAmount: 0 }).expect(409);

    // The money goes back through the gateway it came from
    const payment = await PaymentModel.findOne({ purpose: 'membership', referenceId: goldId }).lean();
    expect(payment?.refunds).toMatchObject([{ amount: 1399, status: 'done' }]);
    expect(await events(patient.id, 'membership.cancelled')).toHaveLength(1);

    // Benefits stop; the patient sees the cancellation
    expect((await book('09:30')).body.data).toMatchObject({ fee: 500, discount: 0 });
    expect((await mine()).find((m) => m.id === goldId)).toMatchObject({
      status: 'cancelled',
      refundAmount: 1399,
      cancelReason: 'Moving abroad',
    });
  });

  it('guards check-ups and cancellations around a queued renewal', async () => {
    const goldId = (await sell(gold).expect(201)).body.data.id as string;
    const silverId = (await sell(silver).expect(201)).body.data.id as string;

    // One free check-up on Gold: a second is refused
    await request(app).post(`/api/v1/memberships/${goldId}/checkups`).set(as(admin)).expect(200);
    await request(app).post(`/api/v1/memberships/${goldId}/checkups`).set(as(admin)).expect(400);

    const cancel = (id: string, refundAmount: number) =>
      request(app)
        .post(`/api/v1/memberships/${id}/cancel`)
        .set(as(admin))
        .send({ reason: 'Patient request', refundAmount });
    // The running one can't go while its renewal waits
    await cancel(goldId, 0).expect(400);
    await cancel(silverId, 999).expect(200);
    await cancel(goldId, 500).expect(200);

    // Paid in cash: the desk hands it back
    const payment = await PaymentModel.findOne({ purpose: 'membership', referenceId: goldId }).lean();
    expect(payment?.refunds).toMatchObject([{ amount: 500, status: 'manual' }]);
  });

  it('refunds a payment that completes for an attempt the patient abandoned', async () => {
    const abandoned = (await purchase(gold).expect(201)).body.data.id as string;
    const paymentId = await checkout(abandoned);
    await purchase(silver).expect(201); // drops the Gold attempt
    await complete(paymentId);

    expect((await MembershipModel.findById(abandoned).lean())?.status).toBe('cancelled');
    const payment = await PaymentModel.findById(paymentId).lean();
    expect(payment?.refunds).toMatchObject([{ amount: 1999, status: 'done' }]);
    expect(await mine()).toEqual([
      expect.objectContaining({ status: 'pending', plan: expect.objectContaining({ name: 'Silver' }) }),
    ]);
  });
});
