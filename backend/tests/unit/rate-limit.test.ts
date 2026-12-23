import express from 'express';
import request from 'supertest';
import { it, vi } from 'vitest';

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
const { apiRateLimiter } = await import('../../src/core/middleware/security.js');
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
