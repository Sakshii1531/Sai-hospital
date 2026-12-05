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
const questions = (res: request.Response) => (res.body.data as { question: string }[]).map((f) => f.question);

describe('FAQs', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  it('are managed by admins and shown to visitors in order', async () => {
    const add = (question: string) =>
      request(app).post('/api/v1/faqs').set(as(admin)).send({ question, answer: 'An answer.' }).expect(201);
    const a = (await add('How do I book an appointment?')).body.data;
    const b = (await add('What are the visiting hours?')).body.data;
    const c = (await add('Do you accept insurance?')).body.data;
    expect([a.order, b.order, c.order]).toEqual([0, 1, 2]);

    // Only admins may change them
    await request(app)
      .post('/api/v1/faqs')
      .set(as(patient))
      .send({ question: 'Hello there?', answer: 'x' })
      .expect(403);
    await request(app).post('/api/v1/faqs').send({ question: 'Hello there?', answer: 'x' }).expect(401);

    // Hidden ones disappear from the public list but stay in the admin's
    await request(app).patch(`/api/v1/faqs/${b.id}`).set(as(admin)).send({ isActive: false }).expect(200);
    expect(questions(await request(app).get('/api/v1/faqs').expect(200))).toEqual([
      'How do I book an appointment?',
      'Do you accept insurance?',
    ]);
    await request(app).get(`/api/v1/faqs/${b.id}`).expect(404);
    expect((await request(app).get('/api/v1/faqs').set(as(admin))).body.data).toHaveLength(3);

    // Reorder: every id, once
    await request(app)
      .put('/api/v1/faqs/order')
      .set(as(admin))
      .send({ ids: [c.id, a.id] })
      .expect(409);
    const reordered = await request(app)
      .put('/api/v1/faqs/order')
      .set(as(admin))
      .send({ ids: [c.id, b.id, a.id] })
      .expect(200);
    expect(questions(reordered)[0]).toBe('Do you accept insurance?');
    expect(questions(await request(app).get('/api/v1/faqs'))).toEqual([
      'Do you accept insurance?',
      'How do I book an appointment?',
    ]);

    // Delete
    await request(app).delete(`/api/v1/faqs/${a.id}`).set(as(patient)).expect(403);
    await request(app).delete(`/api/v1/faqs/${a.id}`).set(as(admin)).expect(204);
    await request(app).delete(`/api/v1/faqs/${a.id}`).set(as(admin)).expect(404);
    expect(questions(await request(app).get('/api/v1/faqs'))).toEqual(['Do you accept insurance?']);
  });
});
