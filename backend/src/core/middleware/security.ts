import { createHash } from 'node:crypto';

import cors from 'cors';
import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import { env, isTest } from '../../config/env.js';
import { rateLimitStore } from '../../infra/rate-limit-store.js';
import { verifyAccessToken } from '../auth/jwt.js';
import { AppError, ErrorCode } from '../errors.js';

const rateLimitError = () =>
  new AppError(429, ErrorCode.RATE_LIMITED, 'Too many requests, please try again later');

export const securityMiddleware: RequestHandler[] = [
  helmet(),
  cors({
    origin: env.CORS_ORIGINS,
    credentials: true, // refresh-token cookie
    // Lets the app read download file names (receipts, CSV exports) across origins.
    exposedHeaders: ['Content-Disposition'],
  }),
];

/**
 * Who a request counts against: the signed-in account, otherwise the connection. A hospital's desks
 * and its patients' phones share one internet connection, so counting per connection would let one
 * busy screen lock everybody out. Renewing a session has its own count, so browsing never uses it up.
 */
function clientKey(req: Request) {
  const header = req.headers.authorization;
  const user = header?.startsWith('Bearer ') ? verifyAccessToken(header.slice(7)) : null;
  if (user) return `user:${user.id}`;
  const ip = ipKeyGenerator(req.ip ?? '');
  return req.path === '/auth/refresh' ? `refresh:${ip}` : `ip:${ip}`;
}

// Counts are kept in Redis when REDIS_URL is set, so several API instances share them
// (infra/rate-limit-store.ts); otherwise in memory, which suits a single instance.
export const apiRateLimiter = rateLimit({
  ...rateLimitStore('api'),
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: (req) => (clientKey(req).startsWith('user:') ? env.RATE_LIMIT_USER_MAX : env.RATE_LIMIT_MAX),
  keyGenerator: clientKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

/** Tries per account and per connection, in 15 minutes, on the sign-in endpoints. */
export const AUTH_ACCOUNT_MAX = 20;
export const AUTH_CONNECTION_MAX = 200;

/** Whose sign-in this is: the signed-in account, else the mobile, email or one-time token given. */
function accountKey(req: Request) {
  const connection = clientKey(req);
  if (connection.startsWith('user:')) return connection;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const who = [body.mobile, body.email, body.signupToken, body.token].find((v) => typeof v === 'string');
  if (!who) return connection;
  // Digits only for a mobile, so writing it differently doesn't give more tries.
  const name =
    who === body.mobile ? String(who).replace(/\D/g, '').slice(-10) : String(who).trim().toLowerCase();
  return `${connection}:${createHash('sha256').update(name).digest('base64url').slice(0, 22)}`;
}

/**
 * Stricter limits for sign-in endpoints: a few tries per account, and a wider one per connection. The
 * patients and desks of a hospital share one connection, so counting only that would lock everybody
 * out after a handful of sign-ins; counting only accounts would let one visitor try them all.
 */
export const authRateLimiter: RequestHandler[] = [
  rateLimit({
    ...rateLimitStore('authConnection'),
    windowMs: 15 * 60 * 1000,
    limit: AUTH_CONNECTION_MAX,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
    standardHeaders: false,
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, _res, next) => next(rateLimitError()),
  }),
  rateLimit({
    ...rateLimitStore('auth'),
    windowMs: 15 * 60 * 1000,
    limit: AUTH_ACCOUNT_MAX,
    keyGenerator: accountKey,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, _res, next) => next(rateLimitError()),
  }),
];

/** Checking a member ID from a scanned card: enough for a busy counter, too few to guess IDs. */
export const memberVerifyRateLimiter = rateLimit({
  ...rateLimitStore('memberVerify'),
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

/** Public forms that need no account (newsletter sign-up): stops one visitor flooding them. */
export const publicFormRateLimiter = rateLimit({
  ...rateLimitStore('publicForm'),
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

/** The booking form saving its progress: several times per booking, and a whole ward may share one connection. */
export const leadRateLimiter = rateLimit({
  ...rateLimitStore('lead'),
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});
