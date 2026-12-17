import { env } from '../../config/env.js';
import { blogService } from '../blogs/index.js';

/** The website's public pages (frontend routes), most important first. */
export const PUBLIC_PAGES = [
  { path: '/', priority: '1.0', changefreq: 'daily' },
  { path: '/doctors', priority: '0.9', changefreq: 'daily' },
  { path: '/tests', priority: '0.9', changefreq: 'weekly' },
  { path: '/membership', priority: '0.8', changefreq: 'monthly' },
  { path: '/blogs', priority: '0.7', changefreq: 'weekly' },
  { path: '/about', priority: '0.6', changefreq: 'monthly' },
  { path: '/contact', priority: '0.6', changefreq: 'monthly' },
  { path: '/faqs', priority: '0.5', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.2', changefreq: 'yearly' },
  { path: '/terms', priority: '0.2', changefreq: 'yearly' },
] as const;

const escapeXml = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  );

/** sitemap.xml for search engines: the public pages and every published article, on the website's address (APP_URL). */
export async function buildSitemap(): Promise<string> {
  const base = env.APP_URL.replace(/\/$/, '');
  const url = (path: string, extra: string) =>
    `  <url><loc>${escapeXml(`${base}${path}`)}</loc>${extra}</url>`;
  const articles = await blogService.publishedPages();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...PUBLIC_PAGES.map((p) =>
      url(p.path, `<changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority>`),
    ),
    ...articles.map((a) =>
      url(a.path, `<lastmod>${a.updatedAt.toISOString().slice(0, 10)}</lastmod><priority>0.6</priority>`),
    ),
    '</urlset>',
    '',
  ].join('\n');
}
