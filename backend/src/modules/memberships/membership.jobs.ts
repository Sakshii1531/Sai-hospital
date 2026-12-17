import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { defineQueue } from '../../infra/queue.js';
import { membershipService } from './membership.service.js';

/**
 * Memberships, every 15 minutes: members whose membership ends within a week (and who have not
 * renewed) are reminded once, and memberships past their end are marked expired, with a message.
 * Benefits stop at the end date anyway: reads never apply an ended membership.
 */
export const membershipQueue = defineQueue<Record<string, never>>('memberships');

export async function scheduleMembershipSweep() {
  await membershipQueue.schedule('membership-sweep', 15 * 60_000, 'sweep', {});
}

export const processMembershipJob: Processor = async (job) => {
  const { reminded, expired } = await membershipService.sweep();
  if (reminded || expired) logger.info({ jobId: job.id, reminded, expired }, 'Membership sweep');
};
