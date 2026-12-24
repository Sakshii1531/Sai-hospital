import express from 'express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';

// The limiters are off in tests; this one is about them (counted in memory: the Redis store has
// tests of its own).
vi.mock('../../src/config/env.js', async (original) => {
  const actual = await original<{ env: object }>();
  return {
    ...actual,
    isTest: false,
    env: { ...actual.env, RATE_LIMIT_MAX: 2, RATE_LIMIT_USER_MAX: 4, REDIS_URL: undefined },
  };
});

const { signAccessToken } = await import('../../src/core/auth/jwt.js');
const { apiRateLimiter, authRateLimiter, AUTH_ACCOUNT_MAX, AUTH_CONNECTION_MAX } =
  await import('../../src/core/middleware/security.js');
const { errorHandler } = await import('../../src/core/middleware/error-handler.js');

it('counts each signed-in account on its own, apart from visitors on the same connection', async () => {
  const app = express();
  app.use(apiRateLimiter, (_req, res) => void res.sendStatus(200));
  app.use(errorHandler);
  const as = (id?: string, path = '/x') => {
    const req = request(app).get(path);
    if (id) req.set('Authorization', `Bearer ${signAccessToken({ id, role: 'patient', permissions: [] })}`);
    return req;
  };

  await as().expect(200);
  await as().expect(200);
  await as().expect(429);
  // Same connection, but renewing a session and signed-in people are not held up by it.
  await as(undefined, '/auth/refresh').expect(200);
  for (let i = 0; i < 4; i++) await as('a'.repeat(24)).expect(200);
  await as('a'.repeat(24)).expect(429);
  await as('b'.repeat(24)).expect(200);
  // A made-up token doesn't get an allowance of its own.
  await request(app).get('/x').set('Authorization', 'Bearer nonsense').expect(429);
});

it('counts sign-in tries per account, so a shared connection is not locked out by one of them', async () => {
  const app = express();
  app.use(express.json(), authRateLimiter);
  app.use((_req, res) => void res.sendStatus(200));
  app.use(errorHandler);
  const attempt = (body: object) => request(app).post('/auth/otp/request').send(body);

  for (let i = 0; i < AUTH_ACCOUNT_MAX; i++) await attempt({ mobile: '9876543210' }).expect(200);
  await attempt({ mobile: '9876543210' }).expect(429);
  await attempt({ mobile: '+91 98765-43210' }).expect(429); // the same number, written differently
  await attempt({ mobile: '9876543211' }).expect(200);
  await attempt({ email: 'desk@example.com' }).expect(200);
  // One visitor trying many accounts still runs out.
  let allowed = 0;
  for (let i = 0; i < AUTH_CONNECTION_MAX; i++)
    if ((await attempt({ mobile: String(7_000_000_000 + i) })).status === 200) allowed += 1;
  expect(allowed).toBe(AUTH_CONNECTION_MAX - AUTH_ACCOUNT_MAX - 4);
});
