import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { handleShutdown } from './core/shutdown.js';
import { connectDatabase, disconnectDatabase } from './infra/database.js';
import { closeQueues, startWorker } from './infra/queue.js';
import { closeRedis, isRedisConfigured } from './infra/redis.js';
import {
  appointmentQueue,
  processAppointmentJob,
  scheduleAppointmentSweep,
} from './modules/appointments/index.js';
import { homeVisitQueue, processHomeVisitJob, scheduleHomeVisitSweep } from './modules/home-visits/index.js';
import { labOrderQueue, processLabOrderJob, scheduleLabOrderSweep } from './modules/lab-orders/index.js';
import {
  membershipQueue,
  processMembershipJob,
  scheduleMembershipSweep,
} from './modules/memberships/index.js';
import { emailQueue, processEmailJob } from './modules/notifications/index.js';
import { paymentQueue, processPaymentJob, schedulePaymentReconcile } from './modules/payments/index.js';
import {
  processTeleconsultJob,
  scheduleTeleconsultSweep,
  teleconsultQueue,
} from './modules/teleconsult/index.js';

/**
 * Background job process. Deployed separately from the API so heavy or slow
 * jobs never compete with HTTP requests, and each can scale on its own.
 */
if (!isRedisConfigured()) {
  logger.fatal('REDIS_URL is not set: the worker needs Redis to process background jobs');
  process.exit(1);
}

await connectDatabase(env.MONGODB_URI);

const workers = [
  startWorker(emailQueue, processEmailJob),
  // One at a time: the sweep is quick, and its updates are conditional anyway.
  startWorker(teleconsultQueue, processTeleconsultJob, 1),
  startWorker(appointmentQueue, processAppointmentJob, 1),
  startWorker(labOrderQueue, processLabOrderJob, 1),
  startWorker(homeVisitQueue, processHomeVisitJob, 1),
  startWorker(membershipQueue, processMembershipJob, 1),
  startWorker(paymentQueue, processPaymentJob, 1),
];
await scheduleTeleconsultSweep();
await scheduleAppointmentSweep();
await scheduleLabOrderSweep();
await scheduleHomeVisitSweep();
await scheduleMembershipSweep();
await schedulePaymentReconcile();

logger.info({ queues: workers.map((w) => w.name) }, 'Worker started');

handleShutdown([
  () => Promise.all(workers.map((worker) => worker.close())),
  closeQueues,
  closeRedis,
  disconnectDatabase,
]);
