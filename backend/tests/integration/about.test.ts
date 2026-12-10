import { existsSync } from 'node:fs';
import path from 'node:path';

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

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const storedFile = (url: string) => path.resolve('tests/.uploads/public', url.replace(/^\/media\//, ''));

describe('About us page', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  it('is empty but readable by anyone before an admin writes it', async () => {
    const res = await request(app).get('/api/v1/about').expect(200);
    expect(res.body.data).toEqual({
      values: [],
      stats: [],
      facilities: [],
      achievements: [],
      showDepartments: true,
      gallery: [],
    });
  });

  it('is edited by admins only; "" clears a text and lists are replaced whole', async () => {
    const body = {
      heading: 'Caring for our city since 1998',
      story: 'Founded as a 20-bed clinic.\n\nToday a multi-speciality hospital.',
      vision: 'Quality care within reach of every family.',
      values: [
        { title: 'Compassion', text: '' },
        { title: 'Integrity', text: 'We are honest with patients.' },
      ],
      stats: [{ value: '25+', label: 'Years of care' }],
      achievements: [{ year: '2019', title: 'NABH accreditation' }],
      showDepartments: false,
    };
    await request(app).patch('/api/v1/about').set(as(patient)).send(body).expect(403);
    await request(app).patch('/api/v1/about').send(body).expect(401);

    const saved = (await request(app).patch('/api/v1/about').set(as(admin)).send(body).expect(200)).body.data;
    expect(saved).toMatchObject({
      heading: body.heading,
      story: body.story,
      values: [{ title: 'Compassion' }, { title: 'Integrity', text: 'We are honest with patients.' }],
      stats: [{ value: '25+', label: 'Years of care' }],
      achievements: [{ year: '2019', title: 'NABH accreditation' }],
      showDepartments: false,
    });
    expect(saved.values[0].text).toBeUndefined();

    const cleared = (
      await request(app).patch('/api/v1/about').set(as(admin)).send({ vision: '', values: [] }).expect(200)
    ).body.data;
    expect(cleared.vision).toBeUndefined();
    expect(cleared.values).toEqual([]);
    expect(cleared.heading).toBe(body.heading); // left out = kept

    const publicView = (await request(app).get('/api/v1/about').expect(200)).body.data;
    expect(publicView.story).toBe(body.story);

    // Validation
    await request(app).patch('/api/v1/about').set(as(admin)).send({}).expect(422);
    await request(app)
      .patch('/api/v1/about')
      .set(as(admin))
      .send({ stats: Array.from({ length: 7 }, () => ({ value: '1', label: 'Too many' })) })
      .expect(422);
    await request(app)
      .patch('/api/v1/about')
      .set(as(admin))
      .send({ values: [{ title: '' }] })
      .expect(422);
  });

  it('keeps one story picture, replacing and removing its file', async () => {
    await request(app)
      .put('/api/v1/about/story-image')
      .set(as(patient))
      .attach('image', png, 'a.png')
      .expect(403);
    await request(app)
      .put('/api/v1/about/story-image')
      .set(as(admin))
      .attach('image', Buffer.from('%PDF-1.4'), 'a.pdf')
      .expect(400);

    const first = (
      await request(app)
        .put('/api/v1/about/story-image')
        .set(as(admin))
        .attach('image', png, 'a.png')
        .expect(200)
    ).body.data.storyImageUrl as string;
    expect(first).toMatch(/^\/media\/about\/[\w-]+\.png$/);
    await request(app).get(`/api/v1${first}`).expect(200);

    const second = (
      await request(app)
        .put('/api/v1/about/story-image')
        .set(as(admin))
        .attach('image', png, 'b.png')
        .expect(200)
    ).body.data.storyImageUrl as string;
    expect(second).not.toBe(first);
    expect(existsSync(storedFile(first))).toBe(false);

    const removed = (await request(app).delete('/api/v1/about/story-image').set(as(admin)).expect(200)).body
      .data;
    expect(removed.storyImageUrl).toBeUndefined();
    expect(existsSync(storedFile(second))).toBe(false);
  });

  it('has a photo gallery that admins add to, caption, reorder and remove from', async () => {
    const add = (caption?: string) => {
      const req = request(app).post('/api/v1/about/gallery').set(as(admin));
      if (caption) void req.field('caption', caption);
      return req.attach('image', png, 'photo.png');
    };
    await request(app)
      .post('/api/v1/about/gallery')
      .set(as(patient))
      .attach('image', png, 'p.png')
      .expect(403);
    await request(app).post('/api/v1/about/gallery').set(as(admin)).field('caption', 'No file').expect(400);

    await add('Main building').expect(201);
    const { gallery } = (await add().expect(201)).body.data as { gallery: { id: string; url: string }[] };
    expect(gallery).toHaveLength(2);
    const [a, b] = gallery;

    const captioned = (
      await request(app)
        .patch(`/api/v1/about/gallery/${b!.id}`)
        .set(as(admin))
        .send({ caption: 'ICU' })
        .expect(200)
    ).body.data;
    expect(captioned.gallery[1].caption).toBe('ICU');

    const reordered = (
      await request(app)
        .put('/api/v1/about/gallery/order')
        .set(as(admin))
        .send({ ids: [b!.id, a!.id] })
        .expect(200)
    ).body.data;
    expect(reordered.gallery.map((g: { id: string }) => g.id)).toEqual([b!.id, a!.id]);
    await request(app)
      .put('/api/v1/about/gallery/order')
      .set(as(admin))
      .send({ ids: [a!.id] })
      .expect(400);

    const after = (await request(app).delete(`/api/v1/about/gallery/${a!.id}`).set(as(admin)).expect(200))
      .body.data;
    expect(after.gallery.map((g: { id: string }) => g.id)).toEqual([b!.id]);
    expect(existsSync(storedFile(a!.url))).toBe(false);
    await request(app).delete(`/api/v1/about/gallery/${a!.id}`).set(as(admin)).expect(404);
  });

  it('holds at most 12 gallery photos', async () => {
    for (let i = 0; i < 12; i++) {
      await request(app)
        .post('/api/v1/about/gallery')
        .set(as(admin))
        .attach('image', png, 'p.png')
        .expect(201);
    }
    await request(app).post('/api/v1/about/gallery').set(as(admin)).attach('image', png, 'p.png').expect(400);
  });
});
