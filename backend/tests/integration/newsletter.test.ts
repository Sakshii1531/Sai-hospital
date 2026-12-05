import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

async function tokenFor(role: 'admin' | 'patient') {
  const email = `${role}@example.com`;
  await UserModel.create({ name: role, email, role, passwordHash: await hashPassword('password123') });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });
  return res.body.data.accessToken as string;
}
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('newsletter', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  it('lets anyone sign up once and only admins see or remove subscribers', async () => {
    const subscribe = (email: string) => request(app).post('/api/v1/newsletter/subscribers').send({ email });
    expect((await subscribe('Reader@Example.com').expect(200)).body.data).toEqual({ subscribed: true });
    // Signing up again is not an error, and adds no duplicate
    await subscribe('reader@example.com').expect(200);
    await subscribe('not-an-email').expect(422);

    await request(app).get('/api/v1/newsletter/subscribers').expect(401);
    await request(app).get('/api/v1/newsletter/subscribers').set(as(patient)).expect(403);
    const list = await request(app).get('/api/v1/newsletter/subscribers').set(as(admin)).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].email).toBe('reader@example.com');

    const id = list.body.data[0].id as string;
    await request(app).delete(`/api/v1/newsletter/subscribers/${id}`).set(as(admin)).expect(204);
    expect((await request(app).get('/api/v1/newsletter/subscribers').set(as(admin))).body.data).toHaveLength(
      0,
    );
  });

  it('keeps social profile links in site settings', async () => {
    await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ instagramUrl: 'http://instagram.com/x' })
      .expect(422);
    await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ instagramUrl: 'https://instagram.com/saihospital', xUrl: 'https://x.com/saihospital' })
      .expect(200);
    const settings = (await request(app).get('/api/v1/settings').expect(200)).body.data;
    expect(settings).toMatchObject({
      instagramUrl: 'https://instagram.com/saihospital',
      xUrl: 'https://x.com/saihospital',
    });
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ xUrl: '' }).expect(200);
    expect((await request(app).get('/api/v1/settings')).body.data.xUrl).toBeUndefined();
  });
});
