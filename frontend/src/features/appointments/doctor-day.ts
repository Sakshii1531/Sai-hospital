import type { Appointment, QueueBoard } from '@/types/api';

/**
 * A doctor's day, sorted into who needs what. `waiting` is in the order they will be called: the
 * API's "next" rule (checked-in priority members first, then by appointment time).
 */
export function dayGroups(board: Pick<QueueBoard, 'entries' | 'nowServingId'>) {
  const is = (status: Appointment['status']) => board.entries.filter((a) => a.status === status);
  return {
    serving: board.entries.find((a) => a.id === board.nowServingId),
    waiting: is('checked_in')
      .filter((a) => !a.calledAt)
      .sort(
        (a, b) => Number(b.priority) - Number(a.priority) || Date.parse(a.startsAt) - Date.parse(b.startsAt),
      ),
    /** Called in before the current patient and not marked done yet. */
    stillIn: is('checked_in').filter((a) => a.calledAt && a.id !== board.nowServingId),
    expected: is('booked'),
    seen: is('completed'),
    missed: board.entries.filter((a) => ['missed', 'expired', 'no_show'].includes(a.status)),
  };
}

export const minutesSince = (iso: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));

/** Minutes past the appointment time, for a patient who hasn't arrived (0 until then). */
export const lateBy = (a: Pick<Appointment, 'startsAt'>, now: number) => minutesSince(a.startsAt, now);

/** "under a minute", "12 min", "3 h 20 min" */
export function spanLabel(minutes: number) {
  if (minutes < 1) return 'under a minute';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/**
 * About when each waiting patient (in calling order) will be called: after what is left of the
 * current consultation, then one slot each. Everyone in the list is here already, so nobody
 * waits for their booked time.
 */
export function expectedCalls(
  waiting: unknown[],
  slotMinutes: number,
  now: number,
  servingSince?: string,
): string[] {
  const slot = slotMinutes * 60_000;
  const left = servingSince ? Math.max(0, slot - Math.max(0, now - Date.parse(servingSince))) : 0;
  return waiting.map((_, i) => new Date(now + left + i * slot).toISOString());
}
