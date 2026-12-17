import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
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
  return (await signIn(app, email)).body.data.accessToken as string;
}
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

describe('announcements & offers', () => {
  let admin: string;
  let patient: string;
  let branchA: string;
  let branchB: string;
  const today = hospitalToday();

  const add = (body: object, token = admin) =>
    request(app).post('/api/v1/announcements').set(as(token)).send(body);
  const live = async (query = '') =>
    (
      (await request(app).get(`/api/v1/announcements?${query}`).expect(200)).body.data as { title: string }[]
    ).map((x) => x.title);

  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
    const branch = async (name: string, code: string) =>
      (
        await request(app)
          .post('/api/v1/branches')
          .set(as(admin))
          .send({ name, code, address: '1 Road', city: 'Pune', phone: '+91 20 1234 5678' })
          .expect(201)
      ).body.data.id as string;
    branchA = await branch('Main', 'MAIN');
    branchB = await branch('East', 'EAST');
  });

  it('are created by content admins with a kind, badge, link and dates', async () => {
    const offer = (
      await add({
        kind: 'offer',
        title: 'Free diabetes camp',
        description: 'Sugar and HbA1c tests at no charge',
        badge: 'Limited offer',
        ctaLink: '/tests?search=HbA1c',
        ctaLabel: 'Book a test',
        startDate: today,
        endDate: addHospitalDays(today, 7),
      }).expect(201)
    ).body.data;
    expect(offer).toMatchObject({
      kind: 'offer',
      badge: 'Limited offer',
      order: 0,
      state: 'live',
      isActive: true,
    });
    expect(offer.branch).toBeUndefined();

    await add({ kind: 'announcement', title: 'Patients only' }, patient).expect(403);
    await add({ kind: 'offer', title: 'Bad link', ctaLink: 'javascript:alert(1)' }).expect(422);
    await add({
      kind: 'offer',
      title: 'Backwards',
      startDate: today,
      endDate: addHospitalDays(today, -1),
    }).expect(422);
    // A second of the same kind goes to the end; the other kind has its own order.
    expect((await add({ kind: 'offer', title: 'Second' }).expect(201)).body.data.order).toBe(1);
    expect((await add({ kind: 'announcement', title: 'OPD closed' }).expect(201)).body.data.order).toBe(0);
  });

  it('show visitors only what is live: active, within its dates, for their branch', async () => {
    await add({ kind: 'announcement', title: 'Everywhere' }).expect(201);
    await add({ kind: 'announcement', title: 'Main only', branchId: branchA }).expect(201);
    await add({ kind: 'announcement', title: 'East only', branchId: branchB }).expect(201);
    await add({ kind: 'announcement', title: 'Over', endDate: addHospitalDays(today, -1) }).expect(201);
    await add({ kind: 'announcement', title: 'Later', startDate: addHospitalDays(today, 2) }).expect(201);
    const hidden = (await add({ kind: 'announcement', title: 'Hidden' }).expect(201)).body.data;
    await request(app)
      .patch(`/api/v1/announcements/${hidden.id}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    await add({ kind: 'offer', title: 'An offer' }).expect(201);

    expect(await live('kind=announcement')).toEqual(['Everywhere']);
    expect(await live(`kind=announcement&branchId=${branchA}`)).toEqual(['Everywhere', 'Main only']);
    expect(await live(`kind=offer&branchId=${branchA}`)).toEqual(['An offer']);
    // Visitors can't see the rest, even by asking.
    expect(await live('kind=announcement&scope=all')).toEqual(['Everywhere']);
    await request(app).get(`/api/v1/announcements/${hidden.id}`).expect(404);

    const all = (
      await request(app).get('/api/v1/announcements?kind=announcement&scope=all').set(as(admin)).expect(200)
    ).body.data as { title: string; state: string }[];
    expect(Object.fromEntries(all.map((x) => [x.title, x.state]))).toMatchObject({
      Everywhere: 'live',
      Over: 'ended',
      Later: 'scheduled',
      Hidden: 'hidden',
    });
  });

  it('are reordered per kind, cleared field by field, and take an optional picture', async () => {
    const a = (await add({ kind: 'offer', title: 'Offer A', badge: 'New' }).expect(201)).body.data;
    const b = (await add({ kind: 'offer', title: 'Offer B' }).expect(201)).body.data;
    await request(app)
      .put('/api/v1/announcements/order')
      .set(as(admin))
      .send({ kind: 'offer', ids: [b.id, a.id] })
      .expect(200);
    expect(await live('kind=offer')).toEqual(['Offer B', 'Offer A']);
    await request(app)
      .put('/api/v1/announcements/order')
      .set(as(admin))
      .send({ kind: 'offer', ids: [a.id] })
      .expect(409);

    const cleared = (
      await request(app).patch(`/api/v1/announcements/${a.id}`).set(as(admin)).send({ badge: '' }).expect(200)
    ).body.data;
    expect(cleared.badge).toBeUndefined();

    const withPicture = (
      await request(app)
        .put(`/api/v1/announcements/${a.id}/image`)
        .set(as(admin))
        .attach('image', png, 'offer.png')
        .expect(200)
    ).body.data;
    expect(withPicture.imageUrl).toMatch(/^\/media\/announcements\/[\w-]+\.png$/);
    const without = (
      await request(app).delete(`/api/v1/announcements/${a.id}/image`).set(as(admin)).expect(200)
    ).body.data;
    expect(without.imageUrl).toBeUndefined();

    await request(app).delete(`/api/v1/announcements/${a.id}`).set(as(admin)).expect(204);
    expect(await live('kind=offer')).toEqual(['Offer B']);
  });
});
