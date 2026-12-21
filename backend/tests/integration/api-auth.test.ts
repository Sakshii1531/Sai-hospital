import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { getOpenApiDocument } from '../../src/api/openapi.js';
import { createApp } from '../../src/app.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
const anyId = '0123456789abcdef01234567';

/**
 * Every documented route, called without signing in. The ones that answer anything but 401 must be
 * on this exact list, so a new route that forgets to require a session fails here.
 */
const PUBLIC = [
  // Signing in and out
  'post /auth/otp/request',
  'post /auth/otp/verify',
  'post /auth/otp/complete-signup',
  'post /auth/admin/login',
  'post /auth/logout',
  'post /auth/forgot-password',
  'post /auth/reset-password',
  // The website: catalogue, content and settings, read-only
  'get /about',
  'get /announcements',
  'get /announcements/{id}',
  'get /banners',
  'get /banners/{id}',
  'get /blogs',
  'get /blogs/categories',
  'get /blogs/{ref}',
  'get /branches',
  'get /branches/{id}',
  'get /departments',
  'get /departments/{id}',
  'get /diagnostics/tests',
  'get /diagnostics/tests/categories',
  'get /diagnostics/tests/{id}',
  'get /doctors',
  'get /doctors/{id}',
  'get /faqs',
  'get /faqs/{id}',
  'get /memberships/plans',
  'get /memberships/plans/{id}',
  // A membership card's QR link: status, plan and dates only.
  'get /memberships/verify/{memberNo}',
  'get /reviews',
  'get /reviews/{id}',
  'get /seo/sitemap.xml',
  'get /settings',
  'get /home-collection/config',
  'get /home-collection/serviceability',
  // The booking form before signing in: free times, and saving how far the visitor got
  'get /appointments/availability',
  'get /home-collection/slots',
  // A doctor's home visit in the booking form: whether doctors visit the PIN code, and free times
  'get /home-visits/config',
  'get /home-visits/serviceability',
  'get /home-visits/availability',
  'put /leads/session',
  'get /payments/config',
  'post /newsletter/subscribers',
  // Website chat: guests prove the conversation is theirs with its X-Chat-Token instead
  'post /support/conversations',
  'get /support/conversations/{id}',
  'get /support/conversations/{id}/messages',
  'post /support/conversations/{id}/messages',
  // Razorpay calls this, signed with the webhook secret
  'post /payments/webhook',
].sort();

describe('signing in', () => {
  it('is required by every route but the public ones, with the error envelope', async () => {
    const open: string[] = [];
    for (const [path, item] of Object.entries(getOpenApiDocument().paths ?? {})) {
      for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const satisfies Method[]) {
        if (!(item as Record<string, unknown>)[method]) continue;
        const url = `/api/v1${path.replace(/\{\w+\}/g, anyId)}`;
        const res = await (method === 'get' || method === 'delete'
          ? request(app)[method](url)
          : request(app)[method](url).send({}));
        if (res.status === 401) {
          expect(res.body, `${method} ${path}`).toEqual({
            success: false,
            error: { code: 'UNAUTHORIZED', message: expect.any(String), requestId: expect.any(String) },
          });
        } else open.push(`${method} ${path}`);
      }
    }
    expect(open.sort()).toEqual(PUBLIC);
  });

  it('refuses a forged token, a wrong scheme and no token at all', async () => {
    const bad = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);
    expect(bad.body.error.code).toBe('UNAUTHORIZED');
    await request(app).get('/api/v1/users/me').set('Authorization', 'Basic abc').expect(401);
    await request(app).post('/api/v1/auth/logout-all').expect(401);
    await request(app).get('/api/v1/inbox/push').expect(401);
    await request(app).post('/api/v1/auth/refresh').expect(401); // no refresh cookie
    await request(app).get('/api/v1/front-desk/doctors').expect(401);
    await request(app).get('/api/v1/front-desk/patient?mobile=9876543210').expect(401);
  });

  it('validates the password-reset request before anything else', async () => {
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'not-an-email' })
      .expect(422);
    expect(res.body).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: expect.any(Array) },
    });
    // Same answer whether or not the account exists.
    const unknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).toBeLessThan(300);
  });
});
