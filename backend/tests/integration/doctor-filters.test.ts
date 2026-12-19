import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalToday, hospitalWeekday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

/** Find Doctor: filter by the day a doctor consults and by video consultations. */
describe('doctor list filters', () => {
  let admin: string;
  const today = hospitalToday();
  const tomorrow = addHospitalDays(today, 1);

  beforeEach(async () => {
    await UserModel.create({
      name: 'Admin',
      email: 'admin@example.com',
      role: 'admin',
      passwordHash: await hashPassword('password123'),
    });
    admin = (await signIn(app, 'admin@example.com')).body.data.accessToken as string;
    const auth = { Authorization: `Bearer ${admin}` };
    const branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(auth)
        .send({ name: 'Main', code: 'MAIN', address: '1 Road', city: 'Pune', phone: '+91 20 1234 5678' })
        .expect(201)
    ).body.data.id;
    const departmentId = (
      await request(app).post('/api/v1/departments').set(auth).send({ name: 'General Medicine' }).expect(201)
    ).body.data.id;
    const doctor = (name: string, days: number[], offersVideo = false) =>
      request(app)
        .post('/api/v1/doctors')
        .set(auth)
        .send({
          name,
          branchId,
          departmentId,
          qualification: 'MBBS',
          experienceYears: 5,
          consultationFee: 500,
          schedule: days.map((day) => ({ day, start: '09:00', end: '12:00' })),
          offersVideo,
        })
        .expect(201);
    await doctor('Dr. Today', [hospitalWeekday(today)], true);
    await doctor('Dr. Tomorrow', [hospitalWeekday(tomorrow)]);
  });

  const names = async (query: string) =>
    ((await request(app).get(`/api/v1/doctors?${query}`).expect(200)).body.data as { name: string }[])
      .map((d) => d.name)
      .sort();

  it('lists doctors who consult on the given day', async () => {
    expect(await names(`availableOn=${today}`)).toEqual(['Dr. Today']);
    expect(await names(`availableOn=${tomorrow}`)).toEqual(['Dr. Tomorrow']);
    expect(await names('')).toEqual(['Dr. Today', 'Dr. Tomorrow']);
  });

  it('finds doctors by name or speciality', async () => {
    expect(await names('search=tomor')).toEqual(['Dr. Tomorrow']);
    expect(await names('search=general')).toEqual(['Dr. Today', 'Dr. Tomorrow']);
    expect(await names(`search=general&availableOn=${today}`)).toEqual(['Dr. Today']);
    expect(await names('search=cardiology')).toEqual([]);
  });

  it('combines the day with the consultation type', async () => {
    expect(await names(`availableOn=${tomorrow}&offersVideo=true`)).toEqual([]);
    expect(await names(`availableOn=${today}&offersVideo=true`)).toEqual(['Dr. Today']);
    await request(app).get('/api/v1/doctors?availableOn=not-a-date').expect(422);
  });
});
