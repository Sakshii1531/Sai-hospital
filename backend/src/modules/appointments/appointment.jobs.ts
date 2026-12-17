import type { Processor } from 'bullmq';

import { logger } from '../../core/logger.js';
import { defineQueue } from '../../infra/queue.js';
import { appointmentService } from './appointment.service.js';

/**
 * The minute-by-minute run: app bookings whose online payment never came are released, and the
 * grace rule: hospital visits nobody checked in for in time are marked
 * missed, and missed ones past their last valid day expire (see settle in appointment.service.ts).
 * Booked visits coming up get their reminder the day before (see sendReminders).
 * Reads run the same rule for what they show, so this only keeps the rest up to date.
 */
export const appointmentQueue = defineQueue<Record<string, never>>('appointments');

/** Schedules the sweep every minute (BullMQ keeps one schedule per id). */
export async function scheduleAppointmentSweep() {
  await appointmentQueue.schedule('appointment-sweep', 60_000, 'sweep', {});
}

/** Runs in the worker process every minute. */
export const processAppointmentJob: Processor = async (job) => {
  const { released, missed, expired, reminded } = await appointmentService.sweep();
  if (released || missed || expired || reminded)
    logger.info({ jobId: job.id, released, missed, expired, reminded }, 'Appointment sweep');
};
