import { Router } from 'express';

import { buildSitemap } from './sitemap.js';

/** Mounted at /seo: what search engines read. Public. */
export const seoRouter = Router();

seoRouter.get('/sitemap.xml', async (_req, res) => {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  // Search engines fetch it now and then; an hour old is fine.
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(await buildSitemap());
});
