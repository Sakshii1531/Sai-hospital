import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { defineQueue } from '../../infra/queue.js';
import { paymentService } from './payment.service.js';

/**
 * Online payments, every 5 minutes: asks Razorpay about recent payments still open here and
 * settles the ones it took money for (the browser closed before confirming, and no webhook came).
 * Payments opened and never paid are deleted once two days old.
 */
export const paymentQueue = defineQueue<Record<string, never>>('payments');

export async function schedulePaymentReconcile() {
  await paymentQueue.schedule('payment-reconcile', 5 * 60_000, 'reconcile', {});
}

export const processPaymentJob: Processor = async (job) => {
  const { checked, settled, removed } = await paymentService.reconcile();
  if (settled || removed) logger.info({ jobId: job.id, checked, settled, removed }, 'Payment reconciliation');
};
