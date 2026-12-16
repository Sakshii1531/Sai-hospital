import { promisify } from 'node:util';

import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { handleShutdown } from './core/shutdown.js';
import { connectDatabase, disconnectDatabase } from './infra/database.js';
import { live } from './infra/live.js';
import { closeQueues } from './infra/queue.js';
import { closeRedis } from './infra/redis.js';
import { ensureUserIndexes } from './modules/users/index.js';

await connectDatabase(env.MONGODB_URI);
// Accounts without an email (patients signing in by mobile) need the partial unique index.
await ensureUserIndexes().catch((err: unknown) => logger.error({ err }, 'Could not update user indexes'));

if (env.APP_ENV === 'production' && env.OTP_TEST_NUMBERS.size > 0) {
  logger.warn(
    { numbers: [...env.OTP_TEST_NUMBERS.keys()].map((m) => `+91${m.slice(0, 2)}******${m.slice(-2)}`) },
    'OTP_TEST_NUMBERS is set on production: these numbers sign in with a fixed code',
  );
}

if (env.APP_ENV === 'production' && env.MOCK_OTP) {
  logger.warn('MOCK_OTP is on in production: anyone can sign in to any patient account with the fixed code');
}

const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT} (${env.APP_ENV})`);
});

// Open live-update streams first: server.close waits for every open connection.
handleShutdown([
  live.close,
  promisify(server.close.bind(server)),
  closeQueues,
  closeRedis,
  disconnectDatabase,
]);
