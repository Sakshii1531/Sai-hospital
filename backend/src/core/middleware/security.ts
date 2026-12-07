import cors from 'cors';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import { env, isTest } from '../../config/env.js';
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

// In-memory store: fine for a single instance. Switch to a Redis store
// (rate-limit-redis) when running several API instances.
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

/** Stricter limit for credential endpoints (login/register). */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});

/** Public forms that need no account (newsletter sign-up): stops one visitor flooding them. */
export const publicFormRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => isTest,
  handler: (_req, _res, next) => next(rateLimitError()),
});
