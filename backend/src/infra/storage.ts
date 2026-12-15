import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { v2 as cloudinary } from 'cloudinary';

import { env } from '../config/env.js';

/**
 * File storage.
 *
 * Private files (patient documents such as lab reports):
 *
 * - Cloudinary when CLOUDINARY_* is set: uploaded as `authenticated` raw files, so they are
 *   never publicly reachable; downloads use short-lived signed links.
 * - Otherwise the local UPLOAD_DIR, served by `GET /api/v1/files/...` with an HMAC-signed,
 *   expiring query string. Fine for one server; use Cloudinary when running several.
 */

/** A publicly viewable image (e.g. a doctor's photo). */
export interface PublicImage {
  key: string;
  provider: 'cloudinary' | 'local';
  /** Absolute (Cloudinary) or relative to the API base, e.g. "/media/doctors/x.jpg" (local). */
  url: string;
}

export interface StoredFile {
  /** Opaque key to save in the database. */
  key: string;
  provider: 'cloudinary' | 'local';
}

const LINK_TTL_SECONDS = 5 * 60;

/** Accepted public image formats, recognised by their first bytes (not the name or declared type). */
const IMAGE_SIGNATURES = [
  { extension: '.jpg', matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    extension: '.png',
    matches: (b: Buffer) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  },
  {
    extension: '.webp',
    matches: (b: Buffer) =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

/** The file extension of a JPG, PNG or WebP image, or null for anything else. */
export const imageExtension = (buffer: Buffer) =>
  IMAGE_SIGNATURES.find((t) => t.matches(buffer))?.extension ?? null;

const useCloudinary = Boolean(env.CLOUDINARY_CLOUD_NAME);
if (useCloudinary) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

const uploadRoot = path.resolve(env.UPLOAD_DIR);
/** Public images live in their own folder, so /media can never reach a private file. */
const publicRoot = path.join(uploadRoot, 'public');

// Local links are signed with a key derived from the access secret, never the secret itself.
const linkKey = createHmac('sha256', env.JWT_ACCESS_SECRET).update('file-links').digest();
const sign = (key: string, expires: number, name: string) =>
  createHmac('sha256', linkKey).update(`${key}\n${expires}\n${name}`).digest('hex');

export const storage = {
  async save(
    buffer: Buffer,
    { folder, extension }: { folder: string; extension: string },
  ): Promise<StoredFile> {
    const id = `${randomUUID()}${extension}`;
    if (useCloudinary) {
      const result = await new Promise<{ public_id: string }>((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            { resource_type: 'raw', type: 'authenticated', folder: `sai-hospital/${folder}`, public_id: id },
            (error, res) => (error || !res ? reject(error ?? new Error('Upload failed')) : resolve(res)),
          )
          .end(buffer);
      });
      return { key: result.public_id, provider: 'cloudinary' };
    }
    const key = `${folder}/${id}`;
    const file = path.join(uploadRoot, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
    return { key, provider: 'local' };
  },

  /**
   * Saves an image anyone may view. With `fit: 'avatar'` (the default) Cloudinary crops it to a
   * 512px square around the face; `fit: 'banner'` only scales it down to 1400px, keeping its shape
   * and transparency. Locally it is stored as uploaded (the UI sizes it with CSS).
   */
  async savePublicImage(
    buffer: Buffer,
    { folder, extension, fit = 'avatar' }: { folder: string; extension: string; fit?: 'avatar' | 'banner' },
  ): Promise<PublicImage> {
    const id = randomUUID();
    if (useCloudinary) {
      const result = await new Promise<{ public_id: string; secure_url: string }>((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              resource_type: 'image',
              type: 'upload',
              folder: `sai-hospital/${folder}`,
              public_id: id,
              transformation:
                fit === 'avatar'
                  ? [{ width: 512, height: 512, crop: 'fill', gravity: 'face' }]
                  : [{ width: 1400, height: 1400, crop: 'limit' }],
            },
            (error, res) => (error || !res ? reject(error ?? new Error('Upload failed')) : resolve(res)),
          )
          .end(buffer);
      });
      return { key: result.public_id, provider: 'cloudinary', url: result.secure_url };
    }
    const key = `${folder}/${id}${extension}`;
    const file = resolveInside(publicRoot, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
    return { key, provider: 'local', url: `/media/${key}` };
  },

  async removePublicImage({ key, provider }: Pick<PublicImage, 'key' | 'provider'>) {
    if (provider === 'cloudinary') await cloudinary.uploader.destroy(key, { resource_type: 'image' });
    else await unlink(resolveInside(publicRoot, key)).catch(() => undefined);
  },

  /** A locally stored public image, or null. */
  async readPublic(key: string) {
    try {
      return await readFile(resolveInside(publicRoot, key));
    } catch {
      return null;
    }
  },

  async remove({ key, provider }: StoredFile) {
    if (provider === 'cloudinary') {
      await cloudinary.uploader.destroy(key, { resource_type: 'raw', type: 'authenticated' });
    } else {
      await unlink(localPath(key)).catch(() => undefined);
    }
  },

  /** A private file's bytes (for the API to pass on to someone allowed to see it), or null if gone. */
  async read({ key, provider }: StoredFile): Promise<Buffer | null> {
    if (provider === 'cloudinary') {
      const url = cloudinary.utils.private_download_url(key, '', {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 60,
      });
      const res = await fetch(url);
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    }
    try {
      return await readFile(localPath(key));
    } catch {
      return null;
    }
  },

  /** A link valid for a few minutes. `apiBaseUrl` is this API's public origin + /api/v1. */
  downloadLink({ key, provider }: StoredFile, fileName: string, apiBaseUrl: string) {
    const expires = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
    const url =
      provider === 'cloudinary'
        ? cloudinary.utils.private_download_url(key, '', {
            resource_type: 'raw',
            type: 'authenticated',
            expires_at: expires,
          })
        : `${apiBaseUrl}/files/${key}?${new URLSearchParams({
            name: fileName,
            expires: String(expires),
            sig: sign(key, expires, fileName),
          }).toString()}`;
    return { url, expiresAt: new Date(expires * 1000).toISOString() };
  },

  /** Verifies a local link and returns the file, or null if the link is invalid or expired. */
  async readSigned(key: string, query: { name?: string; expires?: string; sig?: string }) {
    const expires = Number(query.expires);
    if (!query.sig || !query.name || !Number.isFinite(expires) || expires < Date.now() / 1000) return null;
    const expected = Buffer.from(sign(key, expires, query.name), 'hex');
    const given = Buffer.from(query.sig, 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      return { buffer: await readFile(localPath(key)), name: query.name };
    } catch {
      return null;
    }
  },
};

/** Resolves a key inside `root`; rejects path traversal. */
function resolveInside(root: string, key: string) {
  const file = path.resolve(root, key);
  if (!file.startsWith(root + path.sep)) throw new Error('Invalid file key');
  return file;
}

const localPath = (key: string) => resolveInside(uploadRoot, key);
