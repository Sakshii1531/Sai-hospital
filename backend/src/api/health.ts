import { Router } from 'express';

import { sendSuccess } from '../core/http/response.js';
import { isDatabaseReady } from '../infra/database.js';
import { isRedisConfigured, pingRedis } from '../infra/redis.js';

export const healthRouter = Router();

/** Liveness: the process is up. */
healthRouter.get('/health', (_req, res) => {
  sendSuccess(res, { status: 'ok', uptime: Math.round(process.uptime()) });
});

/** Readiness: dependencies are reachable, so the instance can take traffic. */
healthRouter.get('/ready', async (_req, res) => {
  // Redis is optional: when it isn't configured it can't make the API "not ready".
  const redis = isRedisConfigured() ? await pingRedis() : 'not_configured';
  const checks = { database: isDatabaseReady(), redis };
  const ready = checks.database && redis !== false;
  sendSuccess(res, { status: ready ? 'ready' : 'unavailable', checks }, { status: ready ? 200 : 503 });
});
