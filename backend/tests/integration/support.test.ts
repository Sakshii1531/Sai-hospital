import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

async function tokenFor(role: 'admin' | 'patient', email = `${role}@example.com`, name = `${role} user`) {
  await UserModel.create({ name, email, role, passwordHash: await hashPassword('password123') });
  const res = await signIn(app, email);
  return res.body.data.accessToken as string;
}
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('site settings', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  it('are public to read, admin-only to change, and clearable', async () => {
    const defaults = await request(app).get('/api/v1/settings').expect(200);
    expect(defaults.body.data).toEqual({
      chatEnabled: true,
      hospitalName: 'Sai Hospital',
      appointmentValidityDays: 0,
      missedGraceMinutes: 15,
      followUpCharge: 'full',
      followUpDiscountPercent: 50,
      followUpValidityDays: 7,
      labValidityDays: 2,
      labOpensAt: '07:00',
      labClosesAt: '19:00',
      fastingWindowEndsAt: '10:00',
      labExpiryRefundPercent: 0,
    });

    // Name and banner text: saved, then cleared back to the default
    const named = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ hospitalName: 'Sai Care Hospital', heroTitle: 'Care you can trust' })
      .expect(200);
    expect(named.body.data).toMatchObject({
      hospitalName: 'Sai Care Hospital',
      heroTitle: 'Care you can trust',
    });
    const unnamed = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ hospitalName: '', heroTitle: '' })
      .expect(200);
    expect(unnamed.body.data.hospitalName).toBe('Sai Hospital');
    expect(unnamed.body.data.heroTitle).toBeUndefined();

    const saved = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({
        supportPhone: '+91 20 4000 1000',
        emergencyPhone: '108',
        supportEmail: 'Help@SaiHospital.example',
        supportHours: 'Mon–Sat, 9 AM – 8 PM',
      })
      .expect(200);
    expect(saved.body.data).toMatchObject({
      supportPhone: '+91 20 4000 1000',
      supportEmail: 'help@saihospital.example',
    });

    // Visitors (no token) see the same contacts
    const publicView = await request(app).get('/api/v1/settings').expect(200);
    expect(publicView.body.data).toMatchObject({
      emergencyPhone: '108',
      supportHours: 'Mon–Sat, 9 AM – 8 PM',
    });

    const cleared = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ supportEmail: '' })
      .expect(200);
    expect(cleared.body.data).not.toHaveProperty('supportEmail');

    await request(app).patch('/api/v1/settings').set(as(patient)).send({ chatEnabled: false }).expect(403);
    await request(app).patch('/api/v1/settings').send({ chatEnabled: false }).expect(401);
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ supportPhone: 'call me' }).expect(422);
  });

  it('keeps the branding: logo and theme colour, admin-only, public to read', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64),
    ]);
    const logo = await request(app)
      .put('/api/v1/settings/logo')
      .set(as(admin))
      .attach('image', png, 'logo.png')
      .expect(200);
    expect(logo.body.data.logoUrl).toMatch(/^\/media\/site\/[\w-]+\.png$/);
    await request(app)
      .put('/api/v1/settings/logo')
      .set(as(patient))
      .attach('image', png, 'logo.png')
      .expect(403);
    await request(app)
      .put('/api/v1/settings/logo')
      .set(as(admin))
      .attach('image', Buffer.from('not an image'), 'logo.png')
      .expect(400);

    const themed = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ themeColor: '#7C3AED' })
      .expect(200);
    expect(themed.body.data.themeColor).toBe('#7c3aed');
    // Too light for white text on buttons, or not a colour.
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ themeColor: '#fde68a' }).expect(422);
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ themeColor: 'purple' }).expect(422);

    expect((await request(app).get('/api/v1/settings').expect(200)).body.data).toMatchObject({
      themeColor: '#7c3aed',
      logoUrl: logo.body.data.logoUrl,
    });
    // Back to the built-in look.
    const reset = await request(app)
      .patch('/api/v1/settings')
      .set(as(admin))
      .send({ themeColor: '' })
      .expect(200);
    expect(reset.body.data.themeColor).toBeUndefined();
    const removed = await request(app).delete('/api/v1/settings/logo').set(as(admin)).expect(200);
    expect(removed.body.data.logoUrl).toBeUndefined();
  });
});

describe('support chat', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin', 'admin@example.com', 'Reception Desk');
    patient = await tokenFor('patient', 'priya@example.com', 'Priya Sharma');
  });

  it('runs a guest chat end to end with the admin', async () => {
    // A guest must say who they are
    await request(app).post('/api/v1/support/conversations').send({ message: 'Hello' }).expect(400);

    const started = await request(app)
      .post('/api/v1/support/conversations')
      .send({ name: 'Ravi Kumar', phone: '+91 98765 43210', message: 'Is the cardiologist in on Saturday?' })
      .expect(201);
    const { conversation, token } = started.body.data;
    expect(token).toEqual(expect.any(String));
    expect(conversation).toMatchObject({
      name: 'Ravi Kumar',
      isPatient: false,
      status: 'open',
      unreadForSupport: 1,
    });
    const guest = { 'X-Chat-Token': token as string };

    // Only the token holder (or staff) can open it; a wrong token looks like a missing chat
    await request(app).get(`/api/v1/support/conversations/${conversation.id}/messages`).expect(404);
    await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set('X-Chat-Token', 'not-the-token')
      .expect(404);
    await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(as(patient))
      .expect(404);

    // Staff see it waiting, read it (clears their unread), and reply
    expect((await request(app).get('/api/v1/support/unread').set(as(admin)).expect(200)).body.data).toEqual({
      conversations: 1,
      messages: 1,
    });
    const list = await request(app).get('/api/v1/support/conversations').set(as(admin)).expect(200);
    expect(list.body.data[0]).toMatchObject({
      id: conversation.id,
      lastMessage: 'Is the cardiologist in on Saturday?',
    });
    await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(as(admin))
      .expect(200);
    const reply = await request(app)
      .post(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(as(admin))
      .send({ body: 'Yes, Dr. Mehta consults 10 AM to 1 PM on Saturdays.' })
      .expect(201);
    expect(reply.body.data).toMatchObject({ sender: 'support', authorName: 'Reception Desk' });
    expect((await request(app).get('/api/v1/support/unread').set(as(admin))).body.data.conversations).toBe(0);

    // The guest sees the reply; reading clears their unread count
    const before = await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}`)
      .set(guest)
      .expect(200);
    expect(before.body.data.unreadForVisitor).toBe(1);
    const thread = await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(guest)
      .expect(200);
    expect(thread.body.data.map((m: { sender: string }) => m.sender)).toEqual(['visitor', 'support']);
    const after = await request(app).get(`/api/v1/support/conversations/${conversation.id}`).set(guest);
    expect(after.body.data.unreadForVisitor).toBe(0);

    // Polling for new messages only
    const since = thread.body.data[1].createdAt as string;
    await new Promise((r) => setTimeout(r, 5));
    await request(app)
      .post(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(guest)
      .send({ body: 'Thank you!' })
      .expect(201);
    const fresh = await request(app)
      .get(`/api/v1/support/conversations/${conversation.id}/messages?after=${encodeURIComponent(since)}`)
      .set(guest)
      .expect(200);
    expect(fresh.body.data.map((m: { body: string }) => m.body)).toEqual(['Thank you!']);

    // Closing, then a new visitor message reopens it
    const closed = await request(app)
      .patch(`/api/v1/support/conversations/${conversation.id}`)
      .set(as(admin))
      .send({ status: 'closed' })
      .expect(200);
    expect(closed.body.data.status).toBe('closed');
    await request(app)
      .post(`/api/v1/support/conversations/${conversation.id}/messages`)
      .set(guest)
      .send({ body: 'One more question' })
      .expect(201);
    expect(
      (await request(app).get(`/api/v1/support/conversations/${conversation.id}`).set(guest)).body.data
        .status,
    ).toBe('open');

    // Visitors cannot use staff routes
    await request(app).get('/api/v1/support/conversations').set(guest).expect(401);
    await request(app)
      .patch(`/api/v1/support/conversations/${conversation.id}`)
      .set(as(patient))
      .send({ status: 'closed' })
      .expect(403);
  });

  it('lets a signed-in patient chat from their account and keeps one open chat', async () => {
    const first = await request(app)
      .post('/api/v1/support/conversations')
      .set(as(patient))
      .send({ message: 'I need my lab report' })
      .expect(201);
    expect(first.body.data.token).toBeUndefined();
    expect(first.body.data.conversation).toMatchObject({
      name: 'Priya Sharma',
      isPatient: true,
      email: 'priya@example.com',
    });

    const second = await request(app)
      .post('/api/v1/support/conversations')
      .set(as(patient))
      .send({ message: 'It was ordered yesterday' })
      .expect(201);
    expect(second.body.data.conversation.id).toBe(first.body.data.conversation.id);
    expect(second.body.data.messages).toHaveLength(2);

    const mine = await request(app).get('/api/v1/support/conversations/mine').set(as(patient)).expect(200);
    expect(mine.body.data.id).toBe(first.body.data.conversation.id);

    // Staff don't start chats from the website
    await request(app)
      .post('/api/v1/support/conversations')
      .set(as(admin))
      .send({ message: 'Hi' })
      .expect(403);
  });

  it('refuses visitor messages while chat is switched off', async () => {
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ chatEnabled: false }).expect(200);
    const res = await request(app)
      .post('/api/v1/support/conversations')
      .send({ name: 'Ravi', phone: '+91 98765 43210', message: 'Hello?' })
      .expect(403);
    expect(res.body.error.message).toMatch(/offline/);
  });

  it('takes Contact page enquiries, even while chat is switched off', async () => {
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ chatEnabled: false }).expect(200);

    // Guests still have to say who they are
    await request(app)
      .post('/api/v1/support/conversations')
      .send({ source: 'contact_form', message: 'Hello' })
      .expect(400);

    const guest = await request(app)
      .post('/api/v1/support/conversations')
      .send({
        source: 'contact_form',
        name: 'Ravi Kumar',
        phone: '+91 98765 43210',
        email: 'ravi@example.com',
        topic: 'lab_test',
        message: 'Please call me about a health check-up package.',
      })
      .expect(201);
    expect(guest.body.data.token).toEqual(expect.any(String));
    expect(guest.body.data.conversation).toMatchObject({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      source: 'contact_form',
      topic: 'lab_test',
      isPatient: false,
      unreadForSupport: 1,
    });

    // An unknown topic is refused
    await request(app)
      .post('/api/v1/support/conversations')
      .send({
        source: 'contact_form',
        topic: 'billing',
        name: 'Ravi Kumar',
        phone: '+91 98765 43210',
        message: 'Hi',
      })
      .expect(422);

    // A patient's enquiry is its own conversation, not added to their open chat
    await request(app).patch('/api/v1/settings').set(as(admin)).send({ chatEnabled: true }).expect(200);
    const chat = await request(app)
      .post('/api/v1/support/conversations')
      .set(as(patient))
      .send({ message: 'Hi there' })
      .expect(201);
    expect(chat.body.data.conversation.source).toBe('chat');
    expect(chat.body.data.conversation.topic).toBeUndefined();
    const form = await request(app)
      .post('/api/v1/support/conversations')
      .set(as(patient))
      .send({ source: 'contact_form', topic: 'appointment', message: 'Can I move my appointment?' })
      .expect(201);
    expect(form.body.data.conversation).toMatchObject({
      source: 'contact_form',
      topic: 'appointment',
      isPatient: true,
    });
    expect(form.body.data.conversation.id).not.toBe(chat.body.data.conversation.id);

    // Staff see where each one came from
    const list = await request(app).get('/api/v1/support/conversations').set(as(admin)).expect(200);
    expect(list.body.data.map((c: { source: string }) => c.source).sort()).toEqual([
      'chat',
      'contact_form',
      'contact_form',
    ]);

    // ...and can list one desk's enquiries
    const appointments = await request(app)
      .get('/api/v1/support/conversations?topic=appointment')
      .set(as(admin))
      .expect(200);
    expect(appointments.body.data.map((c: { id: string }) => c.id)).toEqual([form.body.data.conversation.id]);
  });
});
