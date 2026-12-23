import { existsSync } from 'node:fs';
import path from 'node:path';

import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { BannerModel } from '../../src/modules/banners/banner.model.js';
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

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
/** Where a local public image ("/media/banners/x.png") is stored in tests. */
const storedFile = (url: string) => path.resolve('tests/.uploads/public', url.replace(/^\/media\//, ''));

describe('home banners', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  const add = (fields: Record<string, string> = {}, file: Buffer | null = png, token = admin) => {
    const req = request(app).post('/api/v1/banners').set(as(token));
    for (const [k, v] of Object.entries(fields)) void req.field(k, v);
    return file ? req.attach('image', file, 'banner.png') : req;
  };

  it('are added with an image by admins and listed in order', async () => {
    const a = (
      await add({ title: 'Free check-up camp', subtitle: 'Every Sunday', link: '/doctors' }).expect(201)
    ).body.data;
    expect(a).toMatchObject({ title: 'Free check-up camp', link: '/doctors', order: 0, isActive: true });
    expect(a.imageUrl).toMatch(/^\/media\/banners\/[\w-]+\.png$/);
    const b = (await add().expect(201)).body.data;
    expect(b.order).toBe(1);
    expect(b.title).toBeUndefined();

    // The image is public and served
    await request(app).get(`/api/v1${a.imageUrl}`).expect(200);

    // Only admins; the image is required and must really be an image
    await add({}, png, patient).expect(403);
    await add({ title: 'No picture' }, null).expect(400);
    await add({}, Buffer.from('%PDF-1.4 not an image')).expect(400);
    // Links: a page of this site or a web address, nothing else
    await add({ link: 'javascript:alert(1)' }).expect(422);
    await add({ link: '//evil.example' }).expect(422);
    await add({ link: 'https://example.com/offer' }).expect(201);

    const list = await request(app).get('/api/v1/banners').expect(200);
    expect((list.body.data as { id: string }[]).map((x) => x.id).slice(0, 2)).toEqual([a.id, b.id]);
  });

  it('hides inactive banners from visitors, clears fields and replaces or deletes the image', async () => {
    const banner = (await add({ title: 'Offer', link: '/tests' }).expect(201)).body.data;

    await request(app)
      .patch(`/api/v1/banners/${banner.id}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    expect((await request(app).get('/api/v1/banners').expect(200)).body.data).toHaveLength(0);
    await request(app).get(`/api/v1/banners/${banner.id}`).expect(404);
    const forAdmin = await request(app).get('/api/v1/banners').set(as(admin)).expect(200);
    expect(forAdmin.body.data).toHaveLength(1);

    // "" clears a text field
    const cleared = await request(app)
      .patch(`/api/v1/banners/${banner.id}`)
      .set(as(admin))
      .send({ link: '', title: 'New offer' })
      .expect(200);
    expect(cleared.body.data.link).toBeUndefined();
    expect(cleared.body.data.title).toBe('New offer');

    // Replacing the image deletes the old file
    const oldFile = storedFile(banner.imageUrl);
    expect(existsSync(oldFile)).toBe(true);
    const replaced = await request(app)
      .put(`/api/v1/banners/${banner.id}/image`)
      .set(as(admin))
      .attach('image', jpg, 'new.jpg')
      .expect(200);
    expect(replaced.body.data.imageUrl).toMatch(/\.jpg$/);
    expect(existsSync(oldFile)).toBe(false);

    // Deleting removes the record and its image
    await request(app).delete(`/api/v1/banners/${banner.id}`).set(as(patient)).expect(403);
    await request(app).delete(`/api/v1/banners/${banner.id}`).set(as(admin)).expect(204);
    expect(existsSync(storedFile(replaced.body.data.imageUrl))).toBe(false);
    await request(app).delete(`/api/v1/banners/${banner.id}`).set(as(admin)).expect(404);
  });

  it('can have a separate phone picture, added, replaced and removed on its own', async () => {
    const banner = (
      await request(app)
        .post('/api/v1/banners')
        .set(as(admin))
        .attach('image', png, 'wide.png')
        .attach('mobileImage', jpg, 'phone.jpg')
        .expect(201)
    ).body.data;
    expect(banner.imageUrl).toMatch(/\.png$/);
    expect(banner.mobileImageUrl).toMatch(/\.jpg$/);
    const url = `/api/v1/banners/${banner.id}/mobile-image`;

    // A phone picture that is not an image is refused
    await request(app)
      .post('/api/v1/banners')
      .set(as(admin))
      .attach('image', png, 'wide.png')
      .attach('mobileImage', Buffer.from('%PDF-1.4'), 'phone.jpg')
      .expect(400);
    await request(app).put(url).set(as(patient)).attach('image', png, 'p.png').expect(403);

    const replaced = (await request(app).put(url).set(as(admin)).attach('image', png, 'p.png').expect(200))
      .body.data;
    expect(replaced.imageUrl).toBe(banner.imageUrl);
    expect(replaced.mobileImageUrl).toMatch(/\.png$/);
    expect(existsSync(storedFile(banner.mobileImageUrl))).toBe(false);

    await request(app).delete(url).set(as(patient)).expect(403);
    const removed = (await request(app).delete(url).set(as(admin)).expect(200)).body.data;
    expect(removed.mobileImageUrl).toBeUndefined();
    expect(existsSync(storedFile(replaced.mobileImageUrl))).toBe(false);
    expect(existsSync(storedFile(banner.imageUrl))).toBe(true);

    // Deleting the banner deletes both pictures
    const again = (await request(app).put(url).set(as(admin)).attach('image', jpg, 'p.jpg').expect(200)).body
      .data;
    await request(app).delete(`/api/v1/banners/${banner.id}`).set(as(admin)).expect(204);
    expect(existsSync(storedFile(again.mobileImageUrl))).toBe(false);
    expect(existsSync(storedFile(banner.imageUrl))).toBe(false);
  });

  it('are shown on the desktop website unless switched off', async () => {
    const on = (await add().expect(201)).body.data;
    expect(on.showOnDesktop).toBe(true);
    const off = (await add({ showOnDesktop: 'false' }).expect(201)).body.data;
    expect(off.showOnDesktop).toBe(false);
    const res = await request(app)
      .patch(`/api/v1/banners/${off.id}`)
      .set(as(admin))
      .send({ showOnDesktop: true })
      .expect(200);
    expect(res.body.data).toMatchObject({ showOnDesktop: true, isActive: true });

    // Banners saved before the switch existed count as on
    await BannerModel.collection.updateMany({}, { $unset: { showOnDesktop: '' } });
    const list = (await request(app).get('/api/v1/banners').expect(200)).body.data as {
      showOnDesktop: boolean;
    }[];
    expect(list.map((b) => b.showOnDesktop)).toEqual([true, true]);
  });

  it('are reordered by admins with the full list', async () => {
    const a = (await add().expect(201)).body.data;
    const b = (await add().expect(201)).body.data;
    const res = await request(app)
      .put('/api/v1/banners/order')
      .set(as(admin))
      .send({ ids: [b.id, a.id] })
      .expect(200);
    expect((res.body.data as { id: string }[]).map((x) => x.id)).toEqual([b.id, a.id]);
    // A partial list is refused
    await request(app)
      .put('/api/v1/banners/order')
      .set(as(admin))
      .send({ ids: [a.id] })
      .expect(409);
  });
});
