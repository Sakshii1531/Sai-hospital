import { Router } from 'express';

import { AppError } from '../../core/errors.js';
import { storage } from '../../infra/storage.js';

const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * Public images stored locally (doctor photos), at /api/v1/media/<key>. No auth: these are meant
 * to be seen by anyone. Keys are random and never reused, so browsers may cache them for good.
 */
export const mediaRouter = Router();

mediaRouter.get('/*key', async (req, res) => {
  const key = (req.params as { key: string[] }).key.join('/');
  const type = IMAGE_TYPES[key.slice(key.lastIndexOf('.')).toLowerCase()];
  const buffer = type ? await storage.readPublic(key).catch(() => null) : null;
  if (!type || !buffer) throw AppError.notFound('Image not found');

  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  // Shown by the web app, which may run on another origin than the API.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(buffer);
});
