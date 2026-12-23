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

const article = (overrides: Record<string, unknown> = {}) => ({
  title: 'Travel Vaccines: How to Get Vaccinated for Yellow Fever',
  category: 'Vaccines',
  excerpt: 'Which vaccines to get before you travel, and when.',
  authorName: 'Dr Asha Rao, MD',
  sections: [
    { heading: 'Introduction', body: 'Travelling is exciting.\n\nProtect your health first.' },
    { heading: 'Prevention', body: '- Wash your hands\n- Drink bottled water' },
  ],
  ...overrides,
});

describe('blogs', () => {
  let admin: string;
  let patient: string;
  beforeEach(async () => {
    admin = await tokenFor('admin');
    patient = await tokenFor('patient');
  });

  const create = (body: Record<string, unknown>, token = admin) =>
    request(app).post('/api/v1/blogs').set(as(token)).send(body);

  it('are written by admins as drafts and shown to visitors once published', async () => {
    await create(article(), patient).expect(403);
    await request(app).post('/api/v1/blogs').send(article()).expect(401);
    await create(article({ sections: [] })).expect(422);

    const draft = (await create(article()).expect(201)).body.data;
    expect(draft).toMatchObject({
      slug: 'travel-vaccines-how-to-get-vaccinated-for-yellow-fever',
      isPublished: false,
      readMinutes: 1,
      sections: [{ heading: 'Introduction' }, { heading: 'Prevention' }],
    });
    expect(draft.publishedAt).toBeUndefined();

    // Drafts are hidden from visitors, by id and by slug
    expect((await request(app).get('/api/v1/blogs').expect(200)).body.data).toHaveLength(0);
    await request(app).get(`/api/v1/blogs/${draft.slug}`).expect(404);
    await request(app).get(`/api/v1/blogs/${draft.id}`).expect(404);
    expect((await request(app).get('/api/v1/blogs').set(as(admin)).expect(200)).body.data).toHaveLength(1);

    // Publishing stamps the date; visitors can then open it by its slug
    const published = (
      await request(app)
        .patch(`/api/v1/blogs/${draft.id}`)
        .set(as(admin))
        .send({ isPublished: true })
        .expect(200)
    ).body.data;
    expect(published.publishedAt).toEqual(expect.any(String));
    const page = (await request(app).get(`/api/v1/blogs/${draft.slug}`).expect(200)).body.data;
    expect(page.sections[1].body).toBe('- Wash your hands\n- Drink bottled water');

    // The same title gets its own address
    const twin = (await create(article({ isPublished: true })).expect(201)).body.data;
    expect(twin.slug).toBe(`${draft.slug}-2`);
    await request(app)
      .patch(`/api/v1/blogs/${twin.id}`)
      .set(as(admin))
      .send({ slug: draft.slug })
      .expect(409);
  });

  it('lists newest first, filters by category and search, and names the categories', async () => {
    await create(article({ title: 'Older one', isPublished: true, publishedAt: '2026-04-01' })).expect(201);
    await create(
      article({
        title: 'Hair loss in women',
        category: "Women's health",
        isPublished: true,
        publishedAt: '2026-05-01',
      }),
    ).expect(201);
    await create(article({ title: 'Still a draft', category: 'Dementia' })).expect(201);

    const list = (await request(app).get('/api/v1/blogs').expect(200)).body;
    expect(list.data.map((b: { title: string }) => b.title)).toEqual(['Hair loss in women', 'Older one']);
    expect(list.data[0].sections).toBeUndefined();
    expect(list.meta.total).toBe(2);

    const vaccines = (await request(app).get('/api/v1/blogs?category=vaccines').expect(200)).body.data;
    expect(vaccines.map((b: { title: string }) => b.title)).toEqual(['Older one']);
    const found = (await request(app).get('/api/v1/blogs?search=hair').expect(200)).body.data;
    expect(found).toHaveLength(1);

    expect((await request(app).get('/api/v1/blogs/categories').expect(200)).body.data).toEqual([
      'Vaccines',
      "Women's health",
    ]);
    expect((await request(app).get('/api/v1/blogs/categories').set(as(admin)).expect(200)).body.data).toEqual(
      ['Dementia', 'Vaccines', "Women's health"],
    );
  });

  it('takes a cover picture and deletes it with the article', async () => {
    const blog = (await create(article({ isPublished: true })).expect(201)).body.data;
    const upload = (file: Buffer, token = admin) =>
      request(app).put(`/api/v1/blogs/${blog.id}/image`).set(as(token)).attach('image', file, 'cover.png');

    await upload(png, patient).expect(403);
    await upload(Buffer.from('%PDF-1.4 not an image')).expect(400);
    const withCover = (await upload(png).expect(200)).body.data;
    expect(withCover.coverImageUrl).toMatch(/^\/media\/blogs\/[\w-]+\.png$/);
    expect(existsSync(storedFile(withCover.coverImageUrl))).toBe(true);

    // Replacing removes the old file
    const replaced = (await upload(png).expect(200)).body.data;
    expect(existsSync(storedFile(withCover.coverImageUrl))).toBe(false);

    await request(app).delete(`/api/v1/blogs/${blog.id}`).set(as(patient)).expect(403);
    await request(app).delete(`/api/v1/blogs/${blog.id}`).set(as(admin)).expect(204);
    expect(existsSync(storedFile(replaced.coverImageUrl))).toBe(false);
    await request(app).get(`/api/v1/blogs/${blog.slug}`).expect(404);
  });
});
