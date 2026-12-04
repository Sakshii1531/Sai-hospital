import { randomUUID } from 'node:crypto';

import cookieParser from 'cookie-parser';
import express from 'express';
import { pinoHttp } from 'pino-http';

import { createDocsRouter } from './api/openapi.js';
import { healthRouter } from './api/health.js';
import { v1Router } from './api/v1.js';
import { API_V1_PREFIX } from './config/constants.js';
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { errorHandler, notFoundHandler } from './core/middleware/error-handler.js';
import { apiRateLimiter, securityMiddleware } from './core/middleware/security.js';

/** Builds the Express app without opening connections, so tests can use it directly. */
export function createApp() {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 128 ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/health' },
    }),
  );
  app.use(securityMiddleware);
  // Razorpay webhooks are verified against the exact bytes sent, so keep that body raw.
  app.use(`${API_V1_PREFIX}/payments/webhook`, express.raw({ type: '*/*', limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use(healthRouter);
  if (env.API_DOCS_ENABLED) app.use('/api/docs', createDocsRouter());
  app.use(API_V1_PREFIX, apiRateLimiter, v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
