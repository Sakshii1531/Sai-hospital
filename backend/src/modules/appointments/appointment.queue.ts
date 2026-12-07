import type { Appointment } from './appointment.model.js';
import type { QueueStatusDto } from './appointment.validators.js';

/**
 * A doctor's live queue for one day, ordered by appointment time.
 *
 * - Waiting: booked or checked in, and not yet called.
 * - Now serving: the checked-in patient the front desk called in most recently (there is no
 *   doctor app, so "Call in" at the front desk is what moves the queue).
 * - Done: completed. Cancelled and no-show visits leave the queue.
 */
export const isWaiting = (a: Appointment) =>
  (a.status === 'booked' || a.status === 'checked_in') && !a.calledAt;

export function nowServing(day: Appointment[]): Appointment | undefined {
  let current: Appointment | undefined;
  for (const a of day) {
    if (a.status !== 'checked_in' || !a.calledAt) continue;
    if (!current || a.calledAt > current.calledAt!) current = a;
  }
  return current;
}

/**
 * Where one appointment stands in its doctor's queue. `expectedAt` is the later of the slot
 * time and "now + (people ahead, plus whoever is with the doctor) × slot length": the doctor
 * doesn't see anyone before their slot, but may run late.
 */
export function queueStatus(
  me: Appointment,
  day: Appointment[],
  { slotMinutes, now, today }: { slotMinutes: number; now: Date; today: string },
): QueueStatusDto {
  const base = {
    appointmentId: me._id.toString(),
    token: me.token,
    date: me.date,
    checkedIn: me.status === 'checked_in',
    updatedAt: now.toISOString(),
  };
  const idle = { nowServingToken: null, ahead: null, expectedAt: null };

  if (me.status === 'completed') return { ...base, ...idle, phase: 'done' };
  if (me.status === 'cancelled' || me.status === 'no_show' || me.date < today)
    return { ...base, ...idle, phase: 'closed' };
  if (me.date > today) return { ...base, ...idle, phase: 'upcoming' };

  const serving = nowServing(day);
  if (me.calledAt && me.status === 'checked_in')
    return {
      ...base,
      nowServingToken: serving?.token ?? me.token,
      ahead: 0,
      expectedAt: null,
      phase: 'your_turn',
    };

  const myId = me._id.toString();
  const ahead = day.filter(
    (a) => isWaiting(a) && a.startsAt < me.startsAt && a._id.toString() !== myId,
  ).length;
  const busy = (ahead + (serving ? 1 : 0)) * slotMinutes * 60_000;
  const expectedAt = new Date(Math.max(now.getTime() + busy, me.startsAt.getTime()));
  return {
    ...base,
    phase: 'waiting',
    nowServingToken: serving?.token ?? null,
    ahead,
    expectedAt: expectedAt.toISOString(),
  };
}

/** The front desk's "Call next": checked-in priority members first, then by appointment time. */
export function nextToCall(day: Appointment[]): Appointment | undefined {
  const arrived = day.filter((a) => a.status === 'checked_in' && !a.calledAt);
  return arrived.find((a) => a.priority) ?? arrived[0];
}
