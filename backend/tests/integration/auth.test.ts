import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { signAccessToken } from '../../src/core/auth/jwt.js';
import { TERMS_VERSION } from '../../src/core/legal.js';
import { OtpChallengeModel } from '../../src/modules/auth/otp.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { SessionModel } from '../../src/modules/auth/session.model.js';
import { REFRESH_GRACE_MS } from '../../src/modules/auth/session.repository.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { requestCode, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

// Keep tests independent of Redis: the queue is an external side effect.
const welcome = vi.hoisted(() => ({ sent: [] as Array<{ email: string }> }));
vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn((u: { email: string }) => welcome.sent.push(u)) },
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

const MOBILE = '9876543210';

const refreshCookie = (res: request.Response) =>
  ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => /^refresh_token(_admin)?=[^;]/.test(c));

const verify = (mobile: string, code: string) =>
  request(app).post('/api/v1/auth/otp/verify').send({ mobile, code });

/** A new patient: code, then name and terms. Returns the sign-up response. */
async function signUp(mobile = MOBILE, extra: Record<string, unknown> = {}) {
  const code = await requestCode(app, mobile);
  const started = await verify(mobile, code).expect(200);
  expect(started.body.data.status).toBe('new_user');
  return request(app)
    .post('/api/v1/auth/otp/complete-signup')
    .send({ signupToken: started.body.data.signupToken, name: 'Asha Patel', acceptTerms: true, ...extra })
    .expect(201);
}

/** An existing patient signs in again (another device). */
async function signInAgain(mobile = MOBILE) {
  const res = await verify(mobile, await requestCode(app, mobile)).expect(200);
  expect(res.body.data.status).toBe('signed_in');
  return res;
}

describe('patient sign-in with mobile OTP', () => {
  it('signs up a new number, reads the profile, refreshes and logs out', async () => {
    const sent = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ mobile: '+91 98765-43210' })
      .expect(200);
    expect(sent.body.data).toMatchObject({
      mobile: '+91 98765 43210',
      expiresInSeconds: 300,
      resendInSeconds: 30,
    });
    expect(sent.body.data.devCode).toMatch(/^\d{6}$/);

    const started = await verify(MOBILE, sent.body.data.devCode).expect(200);
    expect(started.body.data).toMatchObject({ status: 'new_user', mobile: '+91 98765 43210' });
    expect(refreshCookie(started)).toBeUndefined();

    const created = await request(app)
      .post('/api/v1/auth/otp/complete-signup')
      .send({ signupToken: started.body.data.signupToken, name: 'Asha Patel', acceptTerms: true })
      .expect(201);
    expect(created.body.data.user).toMatchObject({
      name: 'Asha Patel',
      role: 'patient',
      mobile: MOBILE,
      phone: '+91 98765 43210',
    });
    expect(created.body.data.user).not.toHaveProperty('email');
    expect(welcome.sent).toHaveLength(0);
    const cookie = refreshCookie(created);
    expect(cookie).toMatch(/HttpOnly/);

    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${created.body.data.accessToken}`)
      .expect(200);
    expect(me.body.data.name).toBe('Asha Patel');

    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie!).expect(200);
    const rotatedCookie = refreshCookie(refreshed)!;
    expect(rotatedCookie).not.toBe(cookie);
    await request(app).post('/api/v1/auth/logout').set('Cookie', rotatedCookie).expect(204);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', rotatedCookie).expect(401);

    // The same number, however it is typed, signs straight in next time
    await OtpChallengeModel.deleteMany({ mobile: MOBILE });
    const resent = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ mobile: '098765 43210' })
      .expect(200);
    const again = await verify('+919876543210', resent.body.data.devCode).expect(200);
    expect(again.body.data.status).toBe('signed_in');
    expect(again.body.data.user.id).toBe(created.body.data.user.id);
    expect(refreshCookie(again)).toMatch(/HttpOnly/);
  });

  it('requires a name and accepting the terms, records the version, and the sign-up token works once', async () => {
    const code = await requestCode(app, MOBILE);
    const { signupToken } = (await verify(MOBILE, code).expect(200)).body.data;
    const complete = (body: object) =>
      request(app)
        .post('/api/v1/auth/otp/complete-signup')
        .send({ signupToken, ...body });

    const refused = await complete({ name: 'A', email: 'nope' }).expect(422);
    expect(refused.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['name', 'email', 'acceptTerms']),
    );
    await complete({ name: 'Asha Patel', acceptTerms: false }).expect(422);

    await complete({ name: 'Asha Patel', email: 'Asha@Example.com', acceptTerms: true }).expect(201);
    const user = await UserModel.findOne({ mobile: MOBILE }).lean();
    expect(user).toMatchObject({ email: 'asha@example.com', termsVersion: TERMS_VERSION });
    expect(user?.termsAcceptedAt).toBeInstanceOf(Date);
    expect(welcome.sent.at(-1)).toMatchObject({ email: 'asha@example.com' });

    const reused = await complete({ name: 'Someone Else', acceptTerms: true }).expect(400);
    expect(reused.body.error.message).toMatch(/took too long/);
    expect(await UserModel.countDocuments()).toBe(1);
  });

  it('keeps the sign-up token when the account is refused, so the patient can fix it and go on', async () => {
    await signUp('9000000009', { email: 'taken@example.com' });
    const code = await requestCode(app, MOBILE);
    const { signupToken } = (await verify(MOBILE, code).expect(200)).body.data;
    const complete = (body: object) =>
      request(app)
        .post('/api/v1/auth/otp/complete-signup')
        .send({ signupToken, name: 'Asha Patel', acceptTerms: true, ...body });

    const taken = await complete({ email: 'taken@example.com' }).expect(409);
    expect(taken.body.error.message).toMatch(/email already exists/);
    await complete({}).expect(201); // same token, without the email
    expect(await UserModel.countDocuments({ mobile: MOBILE })).toBe(1);
  });

  it('lets many patients sign up without an email', async () => {
    await signUp('9000000001');
    await signUp('9000000002');
    expect(await UserModel.countDocuments({ role: 'patient', email: { $exists: false } })).toBe(2);
  });

  it('checks the code: wrong codes are counted, five end it, and a code works once', async () => {
    const code = await requestCode(app, MOBILE);
    const wrong = code === '000000' ? '111111' : '000000';

    const first = await verify(MOBILE, wrong).expect(400);
    expect(first.body.error.details[0]).toMatchObject({
      path: 'code',
      message: "That code isn't right. 4 tries left.",
    });
    for (let i = 0; i < 4; i += 1) await verify(MOBILE, wrong).expect(400);
    const locked = await verify(MOBILE, code).expect(400);
    expect(locked.body.error.message).toMatch(/Too many wrong tries/);

    // A new code works, once
    const fresh = await requestCode(app, MOBILE);
    await verify(MOBILE, fresh).expect(200);
    const replay = await verify(MOBILE, fresh).expect(400);
    expect(replay.body.error.message).toMatch(/expired/);
  });

  it('counts guesses sent at the same moment: no more than five get checked', async () => {
    const code = await requestCode(app, MOBILE);
    const wrong = code === '000000' ? '111111' : '000000';
    await Promise.all(Array.from({ length: 12 }, () => verify(MOBILE, wrong)));
    const challenge = await OtpChallengeModel.findOne({ mobile: MOBILE }).sort({ createdAt: -1 }).lean();
    expect(challenge?.attempts).toBe(5);
    await verify(MOBILE, code).expect(400);
  });

  it('refuses expired codes, codes for another number, and resends sooner than 30 seconds', async () => {
    const code = await requestCode(app, MOBILE);
    await verify('9876500000', code).expect(400);

    const soon = await request(app).post('/api/v1/auth/otp/request').send({ mobile: MOBILE }).expect(429);
    expect(soon.body.error.message).toMatch(/wait \d+ seconds/);

    await OtpChallengeModel.updateMany({ mobile: MOBILE }, { expiresAt: new Date(Date.now() - 1000) });
    const expired = await verify(MOBILE, code).expect(400);
    expect(expired.body.error.message).toMatch(/expired/);
  });

  it('caps codes at five an hour per number', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app).post('/api/v1/auth/otp/request').send({ mobile: MOBILE }).expect(200);
      // Skip the 30-second wait between sends
      await OtpChallengeModel.updateMany(
        { mobile: MOBILE },
        { $set: { createdAt: new Date(Date.now() - 60_000) } },
      );
    }
    const capped = await request(app).post('/api/v1/auth/otp/request').send({ mobile: MOBILE }).expect(429);
    expect(capped.body.error.message).toMatch(/Try again in an hour/);
  });

  it('signs a configured test number in with its fixed code, even on production without SMS', async () => {
    const appEnv = env.APP_ENV;
    env.OTP_TEST_NUMBERS.set('7389961407', '123456');
    env.APP_ENV = 'production';
    try {
      // Other numbers: no SMS gateway on production, so no code can be sent
      const other = await request(app).post('/api/v1/auth/otp/request').send({ mobile: MOBILE }).expect(503);
      expect(other.body.error.message).toMatch(/can't send sign-in codes/);
      // The test number: no SMS, and the code isn't handed back on production
      const sent = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ mobile: '7389961407' })
        .expect(200);
      expect(sent.body.data.devCode).toBeUndefined();
      await verify('7389961407', '000000').expect(400);
      const started = await verify('7389961407', '123456').expect(200);
      expect(started.body.data.status).toBe('new_user');
    } finally {
      env.APP_ENV = appEnv;
      env.OTP_TEST_NUMBERS.delete('7389961407');
    }
  });

  it('keeps the code off the screen on staging: it is only written to the log', async () => {
    const appEnv = env.APP_ENV;
    env.APP_ENV = 'staging';
    try {
      const sent = await request(app).post('/api/v1/auth/otp/request').send({ mobile: MOBILE }).expect(200);
      expect(sent.body.data.devCode).toBeUndefined();
    } finally {
      env.APP_ENV = appEnv;
    }
  });

  it('signs any number in with the fixed code when MOCK_OTP is on, even on production without SMS', async () => {
    const appEnv = env.APP_ENV;
    env.APP_ENV = 'production';
    env.MOCK_OTP = true;
    try {
      for (const mobile of [MOBILE, '+14155550100']) {
        const sent = await request(app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
        expect(sent.body.data.devCode).toBeUndefined();
        await verify(mobile, '000000').expect(400);
        expect((await verify(mobile, '123456').expect(200)).body.data.status).toBe('new_user');
      }
    } finally {
      env.APP_ENV = appEnv;
      env.MOCK_OTP = false;
    }
  });

  it('keeps the same 10 digits in two countries as two accounts', async () => {
    const india = await signUp(MOBILE);
    const abroad = await signUp(`+1${MOBILE}`);
    expect(abroad.body.data.user.mobile).toBe(`+1${MOBILE}`);
    expect(abroad.body.data.user.id).not.toBe(india.body.data.user.id);
    expect((await signInAgain(`+1${MOBILE}`)).body.data.user.id).toBe(abroad.body.data.user.id);
    expect((await signInAgain(`+91 ${MOBILE}`.replace(/\D/g, '').slice(2))).body.data.user.id).toBe(
      india.body.data.user.id,
    );
  });

  it('accepts 10-digit mobiles with a supported country code only', async () => {
    const sent = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ mobile: '+1 415 555 0100' })
      .expect(200);
    expect(sent.body.data.mobile).toBe('+1 41555 50100');
    for (const mobile of [
      '12345',
      '5876543210',
      '+91 5876543210',
      '+1 415 555 010',
      '+999 4155550100',
      'abcdefghij',
    ]) {
      const res = await request(app).post('/api/v1/auth/otp/request').send({ mobile }).expect(422);
      expect(res.body.error.details[0].path).toBe('mobile');
    }
  });

  it('signs an older patient into their account when the number is their profile phone', async () => {
    const old = await UserModel.create({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      role: 'patient',
      passwordHash: await hashPassword('password123'),
      phone: '+91 98765-43210',
    });
    const res = await signInAgain();
    expect(res.body.data.user).toMatchObject({
      id: old._id.toString(),
      email: 'ravi@example.com',
      mobile: MOBILE,
    });
    expect((await UserModel.findById(old._id).lean())?.mobile).toBe(MOBILE);
  });

  it('refuses disabled accounts', async () => {
    await signUp();
    await UserModel.updateOne({ mobile: MOBILE }, { isActive: false });
    const res = await verify(MOBILE, await requestCode(app, MOBILE)).expect(403);
    expect(res.body.error.message).toMatch(/disabled/);
  });

  it('no longer offers email and password sign-up or sign-in for patients', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'A B', email: 'a@b.com', password: 'x' })
      .expect(404);
    await request(app).post('/api/v1/auth/login').send({ email: 'a@b.com', password: 'x' }).expect(404);
  });
});

describe('sessions', () => {
  it('accepts a token exchanged seconds ago: a reload cut off the answer with the new one', async () => {
    const original = refreshCookie(await signUp())!;
    const refresh = (cookie: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);

    await refresh(original).expect(200); // this answer never reached the browser
    const second = refreshCookie(await refresh(original).expect(200))!;
    await refresh(second).expect(200);

    // Signing out ends the tokens still in their grace period too.
    await request(app).post('/api/v1/auth/logout').set('Cookie', second).expect(204);
    await refresh(original).expect(401);
  });

  it('revokes every session when an old refresh token is reused', async () => {
    const original = refreshCookie(await signUp())!;
    const otherDevice = refreshCookie(await signInAgain())!;

    const rotated = refreshCookie(
      await request(app).post('/api/v1/auth/refresh').set('Cookie', original).expect(200),
    )!;

    // Replaying a token rotated a while ago looks like theft...
    await SessionModel.updateMany(
      { rotatedAt: { $exists: true } },
      { rotatedAt: new Date(Date.now() - REFRESH_GRACE_MS - 1000) },
    );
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
    const first = await signUp();
    const second = await signInAgain();

    await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${first.body.data.accessToken}`)
      .expect(204);

    await request(app).post('/api/v1/auth/refresh').set('Cookie', refreshCookie(first)!).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', refreshCookie(second)!).expect(401);
  });
});

describe('own profile', () => {
  it('updates, clears and validates profile fields; patients may add an email', async () => {
    const token = (await signUp()).body.data.accessToken as string;
    const auth = { Authorization: `Bearer ${token}` };

    const updated = await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({
        name: 'Asha P.',
        email: 'Asha@Example.com',
        dateOfBirth: '1990-04-12',
        gender: 'female',
        bloodGroup: 'O+',
        address: '12 MG Road, Pune',
        emergencyContactName: 'Ravi Patel',
        emergencyContactPhone: '+91 91234 56789',
      })
      .expect(200);
    expect(updated.body.data).toMatchObject({ name: 'Asha P.', email: 'asha@example.com', bloodGroup: 'O+' });

    // "" clears a field; the role and sign-in mobile cannot be changed here
    const cleared = await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ address: '', email: '', role: 'admin', mobile: '9999999999' })
      .expect(200);
    expect(cleared.body.data).not.toHaveProperty('address');
    expect(cleared.body.data).not.toHaveProperty('email');
    expect(cleared.body.data).toMatchObject({ role: 'patient', mobile: MOBILE });

    // Another account's email is refused
    await UserModel.create({ name: 'Staff', email: 'desk@example.com', role: 'admin', passwordHash: 'x' });
    const taken = await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ email: 'desk@example.com' })
      .expect(409);
    expect(taken.body.error.details[0].path).toBe('email');

    await request(app).patch('/api/v1/users/me').set(auth).send({ bloodGroup: 'Z+' }).expect(422);
    await request(app).patch('/api/v1/users/me').set(auth).send({ dateOfBirth: '2999-01-01' }).expect(422);
    await request(app).patch('/api/v1/users/me').set(auth).send({}).expect(422);
    await request(app).patch('/api/v1/users/me').send({ name: 'No token' }).expect(401);
  });
});

describe('staff sign-in (admin panel)', () => {
  const STAFF = { email: 'desk@example.com', password: 'password123' };
  const createStaff = async () =>
    UserModel.create({
      name: 'Front Desk',
      email: STAFF.email,
      role: 'admin',
      passwordHash: await hashPassword(STAFF.password),
    });
  const adminLogin = (body: object) => request(app).post('/api/v1/auth/admin/login').send(body);

  it('signs staff in with email and password, without revealing which one was wrong', async () => {
    await createStaff();
    await adminLogin({ email: 'DESK@example.com', password: STAFF.password }).expect(200);
    const wrongPassword = await adminLogin({ email: STAFF.email, password: 'wrong-password' }).expect(401);
    const unknownEmail = await adminLogin({ email: 'ghost@example.com', password: 'whatever1' }).expect(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('keeps a patient and a staff member signed in side by side in one browser', async () => {
    await createStaff();
    const browser = request.agent(app); // keeps cookies, like one browser
    const as = (panel: string) => ({ 'X-Panel': panel });
    await signUp();
    const code = await requestCode(app, MOBILE);
    await browser.post('/api/v1/auth/otp/verify').send({ mobile: MOBILE, code }).expect(200);
    await browser.post('/api/v1/auth/admin/login').send(STAFF).expect(200);

    for (let i = 0; i < 2; i++) {
      const patient = await browser.post('/api/v1/auth/refresh').set(as('patient')).expect(200);
      const staff = await browser.post('/api/v1/auth/refresh').set(as('admin')).expect(200);
      expect(patient.body.data.user.role).toBe('patient');
      expect(staff.body.data.user.role).toBe('admin');
    }
    // Signing out of one panel leaves the other signed in.
    await browser.post('/api/v1/auth/logout').set(as('admin')).expect(204);
    await browser.post('/api/v1/auth/refresh').set(as('admin')).expect(401);
    await browser.post('/api/v1/auth/refresh').set(as('patient')).expect(200);
  });

  it('moves a staff session from the old shared cookie, and never hands it to the patient side', async () => {
    await createStaff();
    const login = await adminLogin(STAFF).expect(200);
    const old = refreshCookie(login)!.split(';')[0]!.replace('refresh_token_admin=', 'refresh_token=');
    const refresh = (panel: string) =>
      request(app).post('/api/v1/auth/refresh').set('Cookie', old).set('X-Panel', panel);
    await refresh('patient').expect(401); // refused without using it up
    const moved = await refresh('admin').expect(200);
    const cookies = moved.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('refresh_token_admin='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refresh_token=;'))).toBe(true);
  });

  it('turns patients away from the admin sign-in', async () => {
    await signUp(MOBILE, { email: 'asha@example.com' });
    // The same answer as for an unknown email: it must not tell who is a patient here.
    const res = await adminLogin({ email: 'asha@example.com', password: 'anything1' }).expect(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });

  it('changes a staff password and signs out other devices; patients have none to change', async () => {
    await createStaff();
    const thisDevice = await adminLogin(STAFF).expect(200);
    const otherDevice = refreshCookie(await adminLogin(STAFF).expect(200))!;
    const change = (token: string, body: object) =>
      request(app).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${token}`).send(body);
    const token = thisDevice.body.data.accessToken as string;

    const wrong = await change(token, { currentPassword: 'not-it', newPassword: 'brand-new-pass' }).expect(
      400,
    );
    expect(wrong.body.error.details[0].path).toBe('currentPassword');
    await change(token, { currentPassword: STAFF.password, newPassword: STAFF.password }).expect(422);
    const changed = await change(token, {
      currentPassword: STAFF.password,
      newPassword: 'brand-new-pass',
    }).expect(200);

    await request(app).post('/api/v1/auth/refresh').set('Cookie', otherDevice).expect(401);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', refreshCookie(changed)!).expect(200);
    await adminLogin(STAFF).expect(401);
    await adminLogin({ ...STAFF, password: 'brand-new-pass' }).expect(200);

    const patient = (await signUp()).body.data.accessToken as string;
    const refused = await change(patient, {
      currentPassword: 'anything',
      newPassword: 'brand-new-pass',
    }).expect(400);
    expect(refused.body.error.message).toMatch(/no password/);
  });
});

describe('authorization', () => {
  async function loginAs(role: 'admin' | 'patient') {
    const email = `${role}@example.com`;
    await UserModel.create({ name: role, email, role, passwordHash: await hashPassword('password123') });
    const res = await signIn(app, email);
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

  it('shows only patients to staff without users.view, whatever role they ask for', async () => {
    const staff = await UserModel.create({
      name: 'Desk',
      email: 'desk2@example.com',
      role: 'admin',
      passwordHash: 'x',
    });
    const patient = await UserModel.create({ name: 'Pat', mobile: '9811111111', role: 'patient' });
    const token = signAccessToken({
      id: staff._id.toString(),
      role: 'admin',
      permissions: ['appointments.manage'],
    });
    const auth = { Authorization: `Bearer ${token}` };

    const all = await request(app).get('/api/v1/users?role=admin').set(auth).expect(200);
    expect(all.body.data.map((u: { id: string }) => u.id)).toEqual([patient._id.toString()]);
    await request(app).get(`/api/v1/users/${staff._id.toString()}`).set(auth).expect(404);
    await request(app).get(`/api/v1/users/${patient._id.toString()}`).set(auth).expect(200);
  });

  it('rejects malformed ids before hitting the database', async () => {
    const token = await loginAs('admin');
    await request(app).get('/api/v1/users/not-an-id').set('Authorization', `Bearer ${token}`).expect(422);
  });
});

describe('forgot and reset password (staff)', () => {
  const STAFF = { email: 'desk@example.com', password: 'password123' };
  const createStaff = async () =>
    UserModel.create({
      name: 'Front Desk',
      email: STAFF.email,
      role: 'admin',
      passwordHash: await hashPassword(STAFF.password),
    });
  const resetToken = () => {
    const text = mail.sent.at(-1)?.text ?? '';
    return new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
  };
  // The email is sent in the background; give it a tick.
  const flush = () => new Promise((r) => setTimeout(r, 10));

  it('emails a one-time link that sets a new password and signs out every device', async () => {
    mail.sent.length = 0;
    await createStaff();
    const oldSession = refreshCookie(
      await request(app).post('/api/v1/auth/admin/login').send(STAFF).expect(200),
    )!;

    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'DESK@example.com' }).expect(204);
    await flush();
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe('desk@example.com');
    const token = resetToken();

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'brand-new-pass' })
      .expect(204);

    await request(app).post('/api/v1/auth/refresh').set('Cookie', oldSession).expect(401);
    await request(app).post('/api/v1/auth/admin/login').send(STAFF).expect(401);
    await request(app)
      .post('/api/v1/auth/admin/login')
      .send({ email: STAFF.email, password: 'brand-new-pass' })
      .expect(200);

    const reused = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'another-pass-1' })
      .expect(400);
    expect(reused.body.error.message).toMatch(/invalid or has expired/);
  });

  it('answers the same for unknown emails and patients, and sends nothing', async () => {
    mail.sent.length = 0;
    await signUp(MOBILE, { email: 'asha@example.com' });
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(204);
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'asha@example.com' }).expect(204);
    await flush();
    expect(mail.sent).toHaveLength(0);
  });

  it('rejects an expired link', async () => {
    mail.sent.length = 0;
    await createStaff();
    await request(app).post('/api/v1/auth/forgot-password').send({ email: STAFF.email }).expect(204);
    await flush();
    const token = resetToken();
    await UserModel.updateOne({}, { passwordResetExpiresAt: new Date(Date.now() - 1000) });
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'brand-new-pass' })
      .expect(400);
  });
});
