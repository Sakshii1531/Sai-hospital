import { Router } from 'express';

import { AppError } from '../../core/errors.js';
import { storage } from '../../infra/storage.js';

const CONTENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

/**
 * Serves locally stored files through signed, expiring links (see infra/storage.ts).
 * No bearer token: the signature is the permission, so the link works in a new browser tab.
 */
export const filesRouter = Router();

filesRouter.get('/*key', async (req, res) => {
  const key = (req.params as { key: string[] }).key.join('/');
  const file = await storage.readSigned(key, req.query as Record<string, string>);
  if (!file) throw AppError.notFound('This link is invalid or has expired');

  const extension = key.slice(key.lastIndexOf('.')).toLowerCase();
  res.setHeader('Content-Type', CONTENT_TYPES[extension] ?? 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(file.buffer);
});
