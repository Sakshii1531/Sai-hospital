import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { teleconsultService } from './teleconsult.service.js';

/** Runs in the worker process every minute. */
export const processTeleconsultJob: Processor = async (job) => {
  const done = await teleconsultService.sweep();
  if (Object.keys(done).length) logger.info({ jobId: job.id, ...done }, 'Video consultation sweep');
};
