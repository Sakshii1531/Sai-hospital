import { defineQueue } from '../../infra/queue.js';

/** The minute-by-minute sweep: unpaid holds, reminders, no-shows (see teleconsultService.sweep). */
export const teleconsultQueue = defineQueue<Record<string, never>>('teleconsult');

/** Schedules the sweep every minute (BullMQ keeps one schedule per id). */
export async function scheduleTeleconsultSweep() {
  await teleconsultQueue.schedule('teleconsult-sweep', 60_000, 'sweep', {});
}
