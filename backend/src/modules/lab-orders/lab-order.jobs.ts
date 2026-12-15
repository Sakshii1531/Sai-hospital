import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { defineQueue } from '../../infra/queue.js';
import { labOrderService } from './lab-order.service.js';

/**
 * Lab bookings, every 5 minutes: unpaid app holds are let go, bookings past their last valid day
 * expire (refund by the hospital's rule, and a message), and paid bookings not used yet get their
 * reminders. Reads expire what they show too; reminders are sent from here only.
 */
export const labOrderQueue = defineQueue<Record<string, never>>('lab-orders');

export async function scheduleLabOrderSweep() {
  await labOrderQueue.schedule('lab-order-sweep', 5 * 60_000, 'sweep', {});
}

export const processLabOrderJob: Processor = async (job) => {
  const { expired, reminded } = await labOrderService.sweep();
  if (expired || reminded) logger.info({ jobId: job.id, expired, reminded }, 'Lab order sweep');
};
