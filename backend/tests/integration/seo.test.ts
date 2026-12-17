import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { BlogModel } from '../../src/modules/blogs/blog.model.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();

describe('sitemap', () => {
  it('lists the public pages and published articles on the website address', async () => {
    const article = (slug: string, isPublished: boolean) => ({
      slug,
      title: `Article ${slug}`,
      category: 'Wellness',
      excerpt: 'A short summary of the article.',
      authorName: 'Dr. Rao',
      isPublished,
      ...(isPublished && { publishedAt: new Date() }),
      sections: [{ heading: 'Intro', body: 'Text' }],
    });
    await BlogModel.collection.insertMany([
      {
        ...article('healthy-heart', true),
        createdAt: new Date(),
        updatedAt: new Date('2026-03-04T10:00:00Z'),
      },
      { ...article('draft-post', false), createdAt: new Date(), updatedAt: new Date() },
    ]);

    const res = await request(app).get('/api/v1/seo/sitemap.xml').expect(200);
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    const base = env.APP_URL.replace(/\/$/, '');
    expect(res.text).toContain(`<loc>${base}/</loc>`);
    expect(res.text).toContain(`<loc>${base}/doctors</loc>`);
    expect(res.text).toContain(`<loc>${base}/blogs/healthy-heart</loc><lastmod>2026-03-04</lastmod>`);
    expect(res.text).not.toContain('draft-post');
    expect(res.text).not.toContain('/admin');
  });
});
