import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

async function tokenFor(role: 'admin' | 'patient', email = `${role}@example.com`) {
  await UserModel.create({
    name: `${role} user`,
    email,
    role,
    passwordHash: await hashPassword('password123'),
  });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });
  return res.body.data.accessToken as string;
}

const tomorrow = () => {
  const d = new Date(`${hospitalToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

describe('family members', () => {
  let admin: string;
  let patient: string;
  let doctorId: string;
  let branchId: string;
  let testId: string;

  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
    branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin))
        .send({ name: 'Main', code: 'MAIN', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
    ).body.data.id;
    const departmentId = (
      await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'General' })
    ).body.data.id;
    doctorId = (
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
    testId = (
      await request(app)
        .post('/api/v1/diagnostics/tests')
        .set(as(admin))
        .send({
          name: 'CBC',
          code: 'CBC',
          price: 400,
          category: 'Pathology',
          turnaroundHours: 12,
          branchIds: [branchId],
        })
    ).body.data.id;
  });

  it('are managed by their patient only, with validation and a limit', async () => {
    const son = await request(app)
      .post('/api/v1/family')
      .set(as(patient))
      .send({ name: 'Aarav Rao', relation: 'child', dateOfBirth: '2018-04-02', gender: 'male' })
      .expect(201);
    expect(son.body.data).toMatchObject({ name: 'Aarav Rao', relation: 'child', dateOfBirth: '2018-04-02' });

    // Validation: names, relations, future birthdays
    await request(app)
      .post('/api/v1/family')
      .set(as(patient))
      .send({ name: 'A1', relation: 'child' })
      .expect(422);
    await request(app)
      .post('/api/v1/family')
      .set(as(patient))
      .send({ name: 'Mira', relation: 'cousin' })
      .expect(422);
    await request(app)
      .post('/api/v1/family')
      .set(as(patient))
      .send({ name: 'Mira', relation: 'child', dateOfBirth: '2999-01-01' })
      .expect(422);

    // Edit, and "" clears an optional field
    const edited = await request(app)
      .patch(`/api/v1/family/${son.body.data.id}`)
      .set(as(patient))
      .send({ name: 'Aarav S. Rao', gender: '' })
      .expect(200);
    expect(edited.body.data.name).toBe('Aarav S. Rao');
    expect(edited.body.data.gender).toBeUndefined();

    // Other patients and admins can't see or touch them
    const other = await tokenFor('patient', 'other@example.com');
    expect((await request(app).get('/api/v1/family').set(as(other)).expect(200)).body.data).toHaveLength(0);
    await request(app)
      .patch(`/api/v1/family/${son.body.data.id}`)
      .set(as(other))
      .send({ name: 'X Y' })
      .expect(404);
    await request(app).delete(`/api/v1/family/${son.body.data.id}`).set(as(other)).expect(404);
    await request(app).get('/api/v1/family').set(as(admin)).expect(403);

    // Up to 10
    for (let i = 0; i < 9; i += 1) {
      await request(app)
        .post('/api/v1/family')
        .set(as(patient))
        .send({ name: `Member ${'abcdefghi'[i]}`, relation: 'other' })
        .expect(201);
    }
    await request(app)
      .post('/api/v1/family')
      .set(as(patient))
      .send({ name: 'One More', relation: 'other' })
      .expect(400);
  });

  it('books visits and lab tests for a family member at full price, kept after removal', async () => {
    // The patient has a membership with discounts, which must not apply to family members
    const planId = (
      await request(app)
        .post('/api/v1/memberships/plans')
        .set(as(admin))
        .send({
          name: 'Gold',
          price: 1999,
          validityDays: 365,
          benefits: [
            { key: 'consultation_discount', type: 'percent', value: 20 },
            { key: 'diagnostics_discount', type: 'percent', value: 10 },
          ],
        })
    ).body.data.id;
    const patientId = (await request(app).get('/api/v1/users/me').set(as(patient))).body.data.id;
    const membership = await request(app)
      .post('/api/v1/memberships')
      .set(as(admin))
      .send({ planId, patientId, method: 'cash' });
    expect(membership.status).toBe(201);

    const mother = (
      await request(app)
        .post('/api/v1/family')
        .set(as(patient))
        .send({ name: 'Sunita Rao', relation: 'parent' })
        .expect(201)
    ).body.data;
    const date = tomorrow();

    const forMother = await request(app)
      .post('/api/v1/appointments')
      .set(as(patient))
      .send({ doctorId, date, time: '09:00', familyMemberId: mother.id })
      .expect(201);
    expect(forMother.body.data).toMatchObject({
      forMember: { id: mother.id, name: 'Sunita Rao', relation: 'parent' },
      fee: 500,
      discount: 0,
    });
    const forSelf = await request(app)
      .post('/api/v1/appointments')
      .set(as(patient))
      .send({ doctorId, date, time: '09:15' })
      .expect(201);
    expect(forSelf.body.data).toMatchObject({ fee: 400, discount: 100 });
    expect(forSelf.body.data.forMember).toBeUndefined();

    const order = await request(app)
      .post('/api/v1/diagnostics/orders')
      .set(as(patient))
      .send({ branchId, testIds: [testId], date, familyMemberId: mother.id })
      .expect(201);
    expect(order.body.data).toMatchObject({ forMember: { name: 'Sunita Rao' }, total: 400, discount: 0 });

    // Payment screen names who it's for
    const payable = await request(app)
      .get('/api/v1/payments/payable')
      .query({ purpose: 'appointment', referenceId: forMother.body.data.id })
      .set(as(patient))
      .expect(200);
    expect(payable.body.data.description).toMatch(/for Sunita Rao$/);

    // Someone else's family member can't be used
    const other = await tokenFor('patient', 'other@example.com');
    await request(app)
      .post('/api/v1/appointments')
      .set(as(other))
      .send({ doctorId, date, time: '09:30', familyMemberId: mother.id })
      .expect(404);

    // Removing the member keeps the history
    await request(app).delete(`/api/v1/family/${mother.id}`).set(as(patient)).expect(204);
    const visit = await request(app)
      .get(`/api/v1/appointments/${forMother.body.data.id}`)
      .set(as(patient))
      .expect(200);
    expect(visit.body.data.forMember.name).toBe('Sunita Rao');
  });
});
