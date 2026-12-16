import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { defineQueue } from '../../infra/queue.js';
import { homeVisitService } from './home-visit.service.js';

/**
 * The minute-by-minute run: payment holds that ran out, visits nobody recorded (missed on the
 * hospital's side), missed visits past their last valid day, and the reminders before that day.
 * Reads run the same rules for what they show, so this keeps the rest up to date.
 */
export const homeVisitQueue = defineQueue<Record<string, never>>('home-visits');

export async function scheduleHomeVisitSweep() {
  await homeVisitQueue.schedule('home-visit-sweep', 60_000, 'sweep', {});
}

export const processHomeVisitJob: Processor = async (job) => {
  const result = await homeVisitService.sweep();
  if (Object.values(result).some(Boolean)) logger.info({ jobId: job.id, ...result }, 'Home visit sweep');
};
