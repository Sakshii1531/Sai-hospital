import { promisify } from 'node:util';

import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { handleShutdown } from './core/shutdown.js';
import { connectDatabase, disconnectDatabase } from './infra/database.js';
import { live } from './infra/live.js';
import { closeQueues } from './infra/queue.js';
import { closeRedis } from './infra/redis.js';
import { ensureBookingIndexes } from './modules/bookings/index.js';
import { inboxService } from './modules/inbox/index.js';
import { ensureUserIndexes } from './modules/users/index.js';

await connectDatabase(env.MONGODB_URI);
// Accounts without an email (patients signing in by mobile) need the partial unique index.
await ensureUserIndexes().catch((err: unknown) => logger.error({ err }, 'Could not update user indexes'));
// Combined bookings with a home collection have no lab order: its unique index must allow that.
await ensureBookingIndexes().catch((err: unknown) =>
  logger.error({ err }, 'Could not update booking indexes'),
);

if (env.APP_ENV === 'production' && env.OTP_TEST_NUMBERS.size > 0) {
  logger.warn(
    { numbers: [...env.OTP_TEST_NUMBERS.keys()].map((m) => `+91${m.slice(0, 2)}******${m.slice(-2)}`) },
    'OTP_TEST_NUMBERS is set on production: these numbers sign in with a fixed code',
  );
}

const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT} (${env.APP_ENV})`);
});

// Emails and phone notifications are sent by this process: those a restart cut short are sent now, and
// looked for again every few minutes.
const resendStuck = () =>
  void inboxService
    .resendStuck()
    .then((sent) => sent && logger.info({ sent }, 'Sent notifications that were cut short'))
    .catch((err: unknown) => logger.error({ err }, 'Could not send notifications that were cut short'));
resendStuck();
const resendTimer = setInterval(resendStuck, 5 * 60_000);

// Open live-update streams first: server.close waits for every open connection.
handleShutdown([
  () => Promise.resolve(clearInterval(resendTimer)),
  live.close,
  promisify(server.close.bind(server)),
  closeQueues,
  closeRedis,
  disconnectDatabase,
]);
