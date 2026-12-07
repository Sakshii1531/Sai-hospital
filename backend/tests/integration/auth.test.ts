import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { TERMS_VERSION } from '../../src/core/legal.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

// Keep tests independent of Redis: the queue is an external side effect.
vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

// Capture outgoing email instead of sending it.
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; text: string }> }));
vi.mock('../../src/infra/mailer.js', () => ({
  sendMail: vi.fn(async (message: { to: string; subject: string; text: string }) => {
    mail.sent.push(message);
  }),
  isMailConfigured: () => true,
}));

useTestDatabase();
const app = createApp();

const credentials = {
  name: 'Asha Patel',
  email: 'Asha@Example.com',
  password: 'sup3r-secret',
  acceptTerms: true,
};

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
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password', 'acceptTerms']));
  });

  it('requires accepting the terms at sign-up, and records which version', async () => {
    const withoutConsent = {
      name: credentials.name,
      email: credentials.email,
      password: credentials.password,
    };
    const refused = await request(app).post('/api/v1/auth/register').send(withoutConsent).expect(422);
    expect(refused.body.error.details).toEqual([
      expect.objectContaining({
        path: 'acceptTerms',
        message: 'Please accept the Terms of use and Privacy policy',
      }),
    ]);
    await request(app)
      .post('/api/v1/auth/register')
      .send({ ...credentials, acceptTerms: false })
      .expect(422);

    await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const user = await UserModel.findOne({ email: 'asha@example.com' }).lean();
    expect(user?.termsVersion).toBe(TERMS_VERSION);
    expect(user?.termsAcceptedAt).toBeInstanceOf(Date);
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

describe('own profile and password', () => {
  const signUp = async () => {
    const res = await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    return { token: res.body.data.accessToken as string, cookie: refreshCookie(res)! };
  };

  it('updates, clears and validates profile fields', async () => {
    const { token } = await signUp();
    const auth = { Authorization: `Bearer ${token}` };

    const updated = await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({
        name: 'Asha P.',
        phone: '+91 98765 43210',
        dateOfBirth: '1990-04-12',
        gender: 'female',
        bloodGroup: 'O+',
        address: '12 MG Road, Pune',
        emergencyContactName: 'Ravi Patel',
        emergencyContactPhone: '+91 91234 56789',
      })
      .expect(200);
    expect(updated.body.data).toMatchObject({ name: 'Asha P.', bloodGroup: 'O+', dateOfBirth: '1990-04-12' });

    // "" clears a field; email and role cannot be changed here
    const cleared = await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ address: '', email: 'other@example.com', role: 'admin' })
      .expect(200);
    expect(cleared.body.data).not.toHaveProperty('address');
    expect(cleared.body.data).toMatchObject({
      email: 'asha@example.com',
      role: 'patient',
      phone: '+91 98765 43210',
    });

    await request(app).patch('/api/v1/users/me').set(auth).send({ bloodGroup: 'Z+' }).expect(422);
    await request(app).patch('/api/v1/users/me').set(auth).send({ dateOfBirth: '2999-01-01' }).expect(422);
    await request(app).patch('/api/v1/users/me').set(auth).send({}).expect(422);
    await request(app).patch('/api/v1/users/me').send({ name: 'No token' }).expect(401);
  });

  it('changes the password and signs out other devices', async () => {
    const { token, cookie: thisDevice } = await signUp();
    const otherDevice = refreshCookie(
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: credentials.email, password: credentials.password })
        .expect(200),
    )!;
    const change = (body: object) =>
      request(app).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${token}`).send(body);

    const wrong = await change({ currentPassword: 'not-it', newPassword: 'brand-new-pass' }).expect(400);
    expect(wrong.body.error.details[0].path).toBe('currentPassword');
    await change({ currentPassword: credentials.password, newPassword: credentials.password }).expect(422);

    const changed = await change({
      currentPassword: credentials.password,
      newPassword: 'brand-new-pass',
    }).expect(200);
    const fresh = refreshCookie(changed)!;
    expect(fresh).toBeTruthy();

    // Old sessions are gone; the fresh one works
    await request(app).post('/api/v1/auth/refresh').set('Cookie', otherDevice).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', fresh).expect(200);
    expect(thisDevice).not.toBe(fresh);

    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(401);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: 'brand-new-pass' })
      .expect(200);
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

describe('forgot and reset password', () => {
  const resetToken = () => {
    const text = mail.sent.at(-1)?.text ?? '';
    return new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
  };
  // The email is sent in the background; give it a tick.
  const flush = () => new Promise((r) => setTimeout(r, 10));

  it('emails a one-time link that sets a new password and signs out every device', async () => {
    mail.sent.length = 0;
    const registered = await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    const oldSession = refreshCookie(registered)!;

    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'ASHA@example.com' }).expect(204);
    await flush();
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('asha@example.com');
    const token = resetToken();

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'brand-new-pass' })
      .expect(204);

    // The old password and the old session no longer work; the new password does.
    await request(app).post('/api/v1/auth/refresh').set('Cookie', oldSession).expect(401);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ ...credentials })
      .expect(401);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: 'brand-new-pass' })
      .expect(200);

    // A link works once.
    const reused = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'another-pass-1' })
      .expect(400);
    expect(reused.body.error.message).toMatch(/invalid or has expired/);
  });

  it('answers the same for unknown emails and sends nothing', async () => {
    mail.sent.length = 0;
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(204);
    await flush();
    expect(mail.sent).toHaveLength(0);
  });

  it('rejects an expired link', async () => {
    mail.sent.length = 0;
    await request(app).post('/api/v1/auth/register').send(credentials).expect(201);
    await request(app).post('/api/v1/auth/forgot-password').send({ email: credentials.email }).expect(204);
    await flush();
    const token = resetToken();
    await UserModel.updateOne({}, { passwordResetExpiresAt: new Date(Date.now() - 1000) });
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'brand-new-pass' })
      .expect(400);
  });
});
