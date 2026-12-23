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

/** Stricter limit for credential endpoints (login/register). */
export const authRateLimiter = rateLimit({
  ...rateLimitStore('auth'),
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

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
