import type { Appointment } from './appointment.model.js';
import type { QueueStatusDto } from './appointment.validators.js';

/**
 * A doctor's live queue for one day, ordered by appointment time.
 *
 * - Waiting: checked in, or booked and still expected; not yet called.
 * - Absent: booked, but the slot is long over and they never checked in. They hold nobody up, so
 *   they are not "ahead" of anyone (and go to the front desk's call-back list).
 * - Now serving: the checked-in patient called in most recently, by the front desk or the doctor
 *   ("My patients").
 * - Done: completed. Cancelled and no-show visits leave the queue.
 */
/** A booked visit counts as missed this long after its slot ends (the patient may just be late). */
export const MISSED_AFTER_MINUTES = 30;

const isAbsent = (a: Appointment, now: Date) =>
  a.status === 'booked' && a.endsAt.getTime() + MISSED_AFTER_MINUTES * 60_000 < now.getTime();

export const isWaiting = (a: Appointment, now: Date) =>
  (a.status === 'booked' || a.status === 'checked_in') && !a.calledAt && !isAbsent(a, now);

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
 * time and "now + what is left of the current consultation + people ahead × slot length": the
 * doctor doesn't see anyone before their slot, but may run late.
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
  const idle = { nowServingToken: null, ahead: null, expectedAt: null, startedAt: null, slotMinutes: null };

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
      startedAt: me.calledAt.toISOString(),
      slotMinutes,
      phase: 'your_turn',
    };

  const myId = me._id.toString();
  const ahead = day.filter(
    (a) => isWaiting(a, now) && a.startsAt < me.startsAt && a._id.toString() !== myId,
  ).length;
  const slotMs = slotMinutes * 60_000;
  // Whoever is with the doctor has used part of their time already; once over it, they may leave
  // any moment.
  const current = serving?.calledAt
    ? Math.max(0, slotMs - Math.max(0, now.getTime() - serving.calledAt.getTime()))
    : 0;
  const busy = current + ahead * slotMs;
  const expectedAt = new Date(Math.max(now.getTime() + busy, me.startsAt.getTime()));
  return {
    ...base,
    phase: 'waiting',
    nowServingToken: serving?.token ?? null,
    ahead,
    expectedAt: expectedAt.toISOString(),
    startedAt: null,
    slotMinutes,
  };
}

/** The front desk's "Call next": checked-in priority members first, then by appointment time. */
export function nextToCall(day: Appointment[]): Appointment | undefined {
  const arrived = day.filter((a) => a.status === 'checked_in' && !a.calledAt);
  return arrived.find((a) => a.priority) ?? arrived[0];
}
