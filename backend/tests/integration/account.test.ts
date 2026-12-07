import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { FamilyMemberModel } from '../../src/modules/family/family.model.js';
import { SubscriberModel } from '../../src/modules/newsletter/newsletter.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('refresh_token='));

const tomorrow = () => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

describe('deleting a patient account', () => {
  it('cancels unpaid visits, refuses while paid visits remain, then erases personal details', async () => {
    await UserModel.create({
      name: 'admin user',
      email: 'admin@example.com',
      role: 'admin',
      passwordHash: await hashPassword('password123'),
    });
    const admin = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin@example.com', password: 'password123' })
    ).body.data.accessToken as string;

    const me = { name: 'Asha Patel', email: 'asha@example.com', password: 'sup3r-secret', acceptTerms: true };
    const registered = await request(app).post('/api/v1/auth/register').send(me).expect(201);
    const token = registered.body.data.accessToken as string;
    const patientId = registered.body.data.user.id as string;
    const cookie = refreshCookie(registered)!;

    const branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin))
        .send({ name: 'Main', code: 'MAIN', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
    ).body.data.id;
    const departmentId = (
      await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'General' })
    ).body.data.id;
    const doctorId = (
      await request(app)
        .post('/api/v1/doctors')
        .set(as(admin))
        .send({
          name: 'Dr. Asha Rao',
          branchId,
          departmentId,
          qualification: 'MBBS',
          experienceYears: 5,
          consultationFee: 500,
          slotMinutes: 15,
          schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
        })
    ).body.data.id;
    const book = (time: string) =>
      request(app)
        .post('/api/v1/appointments')
        .set(as(token))
        .send({ doctorId, date: tomorrow(), time })
        .expect(201)
        .then((r) => r.body.data.id as string);
    const unpaid = await book('09:00');
    const paid = await book('09:15');
    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: paid, method: 'cash' })
      .expect(201);
    await request(app)
      .post('/api/v1/family')
      .set(as(token))
      .send({ name: 'Ravi Patel', relation: 'spouse' })
      .expect(201);
    await request(app).post('/api/v1/newsletter/subscribers').send({ email: 'asha@example.com' });

    // Blocked by the paid visit still to come
    const check = await request(app).get('/api/v1/account/deletion-check').set(as(token)).expect(200);
    expect(check.body.data).toMatchObject({
      canDelete: false,
      willCancel: { appointments: 1, labOrders: 0 },
      hasActiveMembership: false,
      familyMembers: 1,
    });
    expect(check.body.data.blockers[0]).toMatch(/1 paid visit still to come/);
    const wrong = await request(app)
      .post('/api/v1/account/delete')
      .set(as(token))
      .send({ password: 'not-my-password' })
      .expect(400);
    expect(wrong.body.error.message).toBe('Your password is not correct');
    await request(app)
      .post('/api/v1/account/delete')
      .set(as(token))
      .send({ password: me.password })
      .expect(400);
    // Admins can't use it
    await request(app).get('/api/v1/account/deletion-check').set(as(admin)).expect(403);

    // The front desk cancels (and refunds) the paid visit: now it can go
    await request(app)
      .patch(`/api/v1/appointments/${paid}/status`)
      .set(as(admin))
      .send({ status: 'cancelled' })
      .expect(200);
    expect(
      (await request(app).get('/api/v1/account/deletion-check').set(as(token))).body.data.canDelete,
    ).toBe(true);
    await request(app)
      .post('/api/v1/account/delete')
      .set(as(token))
      .send({ password: me.password })
      .expect(204);

    // Unpaid visit cancelled, family and newsletter gone, details erased, signed out everywhere
    const visit = await request(app).get(`/api/v1/appointments/${unpaid}`).set(as(admin)).expect(200);
    expect(visit.body.data).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Account deleted by the patient',
    });
    expect(visit.body.data.patient.name).toBe('Deleted user');
    expect(await FamilyMemberModel.countDocuments({ ownerId: patientId })).toBe(0);
    expect(await SubscriberModel.countDocuments({ email: 'asha@example.com' })).toBe(0);
    const user = await UserModel.findById(patientId).lean();
    expect(user).toMatchObject({
      name: 'Deleted user',
      isActive: false,
      email: `deleted-${patientId}@deleted.invalid`,
    });
    expect(user?.deletedAt).toBeInstanceOf(Date);
    expect(user).not.toHaveProperty('phone');
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: me.email, password: me.password })
      .expect(401);

    // The email is free to sign up again, as a new account
    const again = await request(app).post('/api/v1/auth/register').send(me).expect(201);
    expect(again.body.data.user.id).not.toBe(patientId);
  });
});
