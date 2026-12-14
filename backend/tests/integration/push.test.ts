import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { inboxService, messageEmail } from '../../src/modules/inbox/inbox.service.js';
import { PushSubscriptionModel } from '../../src/modules/inbox/push-subscription.model.js';
import { signIn } from '../helpers/auth.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));
vi.mock('../../src/config/env.js', async (original) => {
  const actual = await original<{ env: object }>();
  return {
    ...actual,
    env: {
      ...actual.env,
      APP_URL: 'https://hospital.example',
      VAPID_PUBLIC_KEY: 'public-key',
      VAPID_PRIVATE_KEY: 'private-key',
      SMTP_HOST: undefined,
    },
  };
});
// The browser makers' push services.
const push = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('web-push', () => {
  class WebPushError extends Error {
    constructor(readonly statusCode: number) {
      super(`Push service answered ${statusCode}`);
    }
  }
  return { WebPushError, sendNotification: push.send };
});

useTestDatabase();
const app = createApp();
const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
});

describe('notifications on the phone', () => {
  let token: string;
  let userId: string;
  const post = (path: string, body: object, as = token) =>
    request(app).post(`/api/v1/inbox/push/${path}`).set('Authorization', `Bearer ${as}`).send(body);
  const notify = async () => {
    await inboxService.notify({
      userId,
      event: 'visit.completed',
      title: 'Visit completed',
      body: 'The prescription is ready.',
      link: '/my-appointments/abc',
    });
    return vi.waitFor(async () => {
      const [m] = await InboxModel.find().sort({ createdAt: -1 }).lean();
      const d = m!.deliveries.find((x) => x.channel === 'push');
      expect(d?.status).not.toBe('pending');
      return d;
    });
  };

  beforeEach(async () => {
    const passwordHash = await hashPassword('password123');
    for (const name of ['asha', 'ravi'])
      await UserModel.create({ name, email: `${name}@example.com`, role: 'patient', passwordHash });
    push.send.mockReset().mockResolvedValue({});
    const res = await signIn(app, 'asha@example.com');
    token = res.body.data.accessToken;
    userId = res.body.data.user.id;
  });

  it('sends every message to the devices switched on, with the page it opens', async () => {
    const config = await request(app)
      .get('/api/v1/inbox/push')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(config.body.data).toEqual({ publicKey: 'public-key' });
    expect(await notify()).toBeUndefined(); // none switched on: not even tried
    await post('subscribe', device('phone')).expect(204);
    await post('subscribe', device('phone')).expect(204); // again on each visit: still one
    expect(await PushSubscriptionModel.countDocuments()).toBe(1);

    expect(await notify()).toMatchObject({ status: 'sent' });
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(push.send.mock.calls[0]![1] as string)).toMatchObject({
      title: 'Visit completed',
      link: '/my-appointments/abc',
    });

    await post('unsubscribe', { endpoint: device('phone').endpoint }).expect(204);
    expect(await notify()).toBeUndefined();
  });

  it('forgets a browser that unsubscribed, and reports other failures for a retry', async () => {
    const { WebPushError } = (await import('web-push')) as unknown as {
      WebPushError: new (s: number) => Error;
    };
    await post('subscribe', device('old')).expect(204);
    push.send.mockRejectedValueOnce(new WebPushError(503));
    expect(await notify()).toMatchObject({ status: 'failed' });
    push.send.mockRejectedValueOnce(new WebPushError(410));
    expect(await notify()).toMatchObject({ status: 'skipped' });
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });

  it('moves a shared phone to whoever signed in last, and only talks to real push services', async () => {
    await post('subscribe', device('shared')).expect(204);
    const next = await signIn(app, 'ravi@example.com');
    await post('subscribe', device('shared'), next.body.data.accessToken).expect(204);
    const [only, ...rest] = await PushSubscriptionModel.find().lean();
    expect(rest).toHaveLength(0);
    expect(only!.userId.toString()).toBe(next.body.data.user.id);

    for (const endpoint of [
      'http://fcm.googleapis.com/x',
      'https://169.254.169.254/latest',
      'https://evil-fcm.googleapis.com.example/x',
    ])
      await post('subscribe', { ...device('x'), endpoint }).expect(422);
  });

  it('stops when the account is signed out everywhere', async () => {
    await post('subscribe', device('phone')).expect(204);
    await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${token}`).expect(204);
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });
});

it('puts a link to the page in the email', () => {
  const mail = messageEmail({
    event: 'visit.prescription_issued',
    title: 'Your prescription is ready',
    body: 'View <it> in the app.',
    link: '/my-appointments/abc',
  });
  expect(mail.text).toContain('View prescription: https://hospital.example/my-appointments/abc');
  expect(mail.html).toContain('href="https://hospital.example/my-appointments/abc"');
  expect(mail.html).toContain('View &lt;it&gt;');
  expect(messageEmail({ event: 'x', title: 'T', body: 'B' }).html).not.toContain('href');
});
