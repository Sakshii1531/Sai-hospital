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

async function tokenFor(role: 'admin' | 'patient') {
  const email = `${role}@example.com`;
  await UserModel.create({ name: role, email, role, passwordHash: await hashPassword('password123') });
  const res = await signIn(app, email);
  return res.body.data.accessToken as string;
}
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const names = (res: request.Response) => (res.body.data as { name: string }[]).map((r) => r.name);
const text = 'Booking was quick and the doctor explained everything.';

describe('patient reviews', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  it('are added by admins and shown to visitors in order', async () => {
    const add = (name: string, extra: object = {}) =>
      request(app)
        .post('/api/v1/reviews')
        .set(as(admin))
        .send({ name, rating: 5, text, ...extra })
        .expect(201);
    const a = (await add('Anita S.', { topic: 'Cardiology' })).body.data;
    const b = (await add('Rahul K.')).body.data;
    expect(a).toMatchObject({ topic: 'Cardiology', rating: 5, order: 0, isActive: true });
    expect(b.order).toBe(1);
    expect(b.topic).toBeUndefined();

    // Ratings are whole stars from 1 to 5
    await request(app)
      .post('/api/v1/reviews')
      .set(as(admin))
      .send({ name: 'X Y', rating: 6, text })
      .expect(422);
    await request(app)
      .post('/api/v1/reviews')
      .set(as(admin))
      .send({ name: 'X Y', rating: 4.5, text })
      .expect(422);

    // Only admins may add them
    await request(app)
      .post('/api/v1/reviews')
      .set(as(patient))
      .send({ name: 'X Y', rating: 5, text })
      .expect(403);

    // An empty topic clears it
    const cleared = await request(app)
      .patch(`/api/v1/reviews/${a.id}`)
      .set(as(admin))
      .send({ topic: '' })
      .expect(200);
    expect(cleared.body.data.topic).toBeUndefined();

    // Hidden ones leave the public list
    await request(app).patch(`/api/v1/reviews/${a.id}`).set(as(admin)).send({ isActive: false }).expect(200);
    expect(names(await request(app).get('/api/v1/reviews').expect(200))).toEqual(['Rahul K.']);

    // Only the shown reviews are ordered: a hidden one can't be placed.
    await request(app)
      .put('/api/v1/reviews/order')
      .set(as(admin))
      .send({ ids: [b.id, a.id] })
      .expect(409);
    // Shown again, it goes to the end; then reorder and delete.
    await request(app).patch(`/api/v1/reviews/${a.id}`).set(as(admin)).send({ isActive: true }).expect(200);
    expect(names(await request(app).get('/api/v1/reviews').expect(200))).toEqual(['Rahul K.', 'Anita S.']);
    await request(app)
      .put('/api/v1/reviews/order')
      .set(as(admin))
      .send({ ids: [a.id, b.id] })
      .expect(200);
    expect(names(await request(app).get('/api/v1/reviews').expect(200))).toEqual(['Anita S.', 'Rahul K.']);
    await request(app)
      .put('/api/v1/reviews/order')
      .set(as(admin))
      .send({ ids: [b.id, a.id] })
      .expect(200);
    expect(names(await request(app).get('/api/v1/reviews').set(as(admin)))).toEqual(['Rahul K.', 'Anita S.']);
    await request(app).delete(`/api/v1/reviews/${b.id}`).set(as(admin)).expect(204);
    expect(names(await request(app).get('/api/v1/reviews'))).toEqual(['Anita S.']);
  });
});
