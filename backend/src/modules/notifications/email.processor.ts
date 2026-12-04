import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import type { EmailJob } from './email.queue.js';

/** Runs in the worker process. Throwing makes BullMQ retry with backoff. */
export const processEmailJob: Processor<EmailJob> = async (job) => {
  const { to, template } = job.data;
  // Plug in the email provider (SES, SendGrid, SMTP, ...) here.
  logger.info({ jobId: job.id, to, template }, 'Email sent (stub)');
};
