import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

// Keep tests independent of Redis: the queue is an external side effect.
vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

const credentials = { name: 'Asha Patel', email: 'Asha@Example.com', password: 'sup3r-secret' };

const refreshCookie = (res: request.Response) =>
  ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('refresh_token='));

describe('auth flow', () => {
  it('registers, reads the profile, refreshes and logs out', async () => {
    const registered = await request(app).post('/api/v1/auth/register').send(credentials).expect(201);

    expect(registered.body.data.user).toMatchObject({ email: 'asha@example.com', role: 'patient' });
    expect(registered.body.data.user).not.toHaveProperty('passwordHash');
    const cookie = refreshCookie(registered);
    expect(cookie).toMatch(/HttpOnly/);

    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${registered.body.data.accessToken}`)
      .expect(200);
    expect(me.body.data.name).toBe('Asha Patel');

    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie!).expect(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();
    const rotatedCookie = refreshCookie(refreshed)!;
    expect(rotatedCookie).not.toBe(cookie);

    await request(app).post('/api/v1/auth/logout').set('Cookie', rotatedCookie).expect(204);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', rotatedCookie).expect(401);
  });

  it('revokes every session when an old refresh token is reused', async () => {
    const registered = await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const original = refreshCookie(registered)!;

    // A second device
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(200);
    const otherDevice = refreshCookie(login)!;

    const rotated = refreshCookie(
      await request(app).post('/api/v1/auth/refresh').set('Cookie', original).expect(200),
    )!;

    // Replaying the already-rotated token looks like theft
    await request(app).post('/api/v1/auth/refresh').set('Cookie', original).expect(401);

    // ...so all sessions are gone, including the legitimate ones
    await request(app).post('/api/v1/auth/refresh').set('Cookie', rotated).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', otherDevice).expect(401);
  });

  it('rejects forged or garbage refresh tokens', async () => {
    await request(app).post('/api/v1/auth/refresh').set('Cookie', 'refresh_token=not-a-jwt').expect(401);
    await request(app).post('/api/v1/auth/refresh').expect(401);
  });

  it('logs out of all devices', async () => {
    const registered = await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: credentials.password });

    await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${registered.body.data.accessToken}`)
      .expect(204);

    await request(app).post('/api/v1/auth/refresh').set('Cookie', refreshCookie(registered)!).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', refreshCookie(login)!).expect(401);
  });

  it('rejects duplicate emails', async () => {
    await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const res = await request(app).post('/api/v1/auth/register').send(credentials).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns field-level validation errors', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A', email: 'nope', password: '123' })
      .expect(422);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('does not reveal whether the email or the password was wrong', async () => {
    await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ghost@example.com', password: 'whatever1' })
      .expect(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });
});

describe('authorization', () => {
  async function loginAs(role: 'admin' | 'patient') {
    const email = `${role}@example.com`;
    await UserModel.create({ name: role, email, role, passwordHash: await hashPassword('password123') });
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' });
    return res.body.data.accessToken as string;
  }

  it('lets admins list users with pagination meta', async () => {
    const token = await loginAs('admin');
    const res = await request(app)
      .get('/api/v1/users?page=1&limit=5')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 5, total: 1, totalPages: 1 });
  });

  it('forbids non-admins', async () => {
    const token = await loginAs('patient');
    const res = await request(app).get('/api/v1/users').set('Authorization', `Bearer ${token}`).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects malformed ids before hitting the database', async () => {
    const token = await loginAs('admin');
    await request(app).get('/api/v1/users/not-an-id').set('Authorization', `Bearer ${token}`).expect(422);
  });
});
