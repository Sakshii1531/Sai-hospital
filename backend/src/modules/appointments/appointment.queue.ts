import type { Appointment } from './appointment.model.js';
import type { QueueStatusDto } from './appointment.validators.js';

/**
 * A doctor's live queue for one day, ordered by appointment time.
 *
 * - Waiting: checked in and not yet called, or booked and their time still to come.
 * - Late: booked, their time has passed and they have not checked in. They hold nobody up, so
 *   they are not "ahead" of anyone: times are never pushed back for someone who isn't there.
 *   Once the grace minutes are over the visit is marked missed (settle in appointment.service.ts).
 * - Now serving: the checked-in patient called in most recently, by the front desk or the doctor
 *   ("My patients").
 * - Done: completed. Cancelled, missed and no-show visits leave the queue.
 */
export const isWaiting = (a: Appointment, now: Date) =>
  !a.calledAt && (a.status === 'checked_in' || (a.status === 'booked' && a.startsAt > now));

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
  {
    slotMinutes,
    graceMinutes,
    now,
    today,
  }: { slotMinutes: number; graceMinutes: number; now: Date; today: string },
): QueueStatusDto {
  const checkedIn = me.status === 'checked_in';
  const base = {
    appointmentId: me._id.toString(),
    token: me.token,
    date: me.date,
    checkedIn,
    checkInBy: null,
    updatedAt: now.toISOString(),
  };
  const idle = { nowServingToken: null, ahead: null, expectedAt: null, startedAt: null, slotMinutes: null };

  if (me.status === 'completed') return { ...base, ...idle, phase: 'done' };
  if (me.status === 'missed') return { ...base, ...idle, phase: 'missed' };
  if (me.status !== 'booked' && !checkedIn) return { ...base, ...idle, phase: 'closed' };
  if (me.date < today) return { ...base, ...idle, phase: 'closed' };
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
  // The same order as `nextToCall`: priority members who are here go before everyone else.
  const priority = (a: Appointment) => Boolean(a.priority && a.status === 'checked_in');
  const before = (a: Appointment) => (priority(a) === priority(me) ? a.startsAt < me.startsAt : priority(a));
  const ahead = day.filter((a) => isWaiting(a, now) && a._id.toString() !== myId && before(a)).length;
  const slotMs = slotMinutes * 60_000;
  // Whoever is with the doctor has used part of their time already; once over it, they may leave
  // any moment.
  const current = serving?.calledAt
    ? Math.max(0, slotMs - Math.max(0, now.getTime() - serving.calledAt.getTime()))
    : 0;
  const busy = current + ahead * slotMs;
  // Not here yet, and their time has come: no estimate that slides along with the clock, but the
  // last moment to check in before the visit is marked missed.
  const late = !checkedIn && me.startsAt <= now;
  const expectedAt = late ? null : new Date(Math.max(now.getTime() + busy, me.startsAt.getTime()));
  return {
    ...base,
    phase: 'waiting',
    ...(!checkedIn && {
      checkInBy: new Date(me.startsAt.getTime() + graceMinutes * 60_000).toISOString(),
    }),
    nowServingToken: serving?.token ?? null,
    ahead,
    expectedAt: expectedAt?.toISOString() ?? null,
    startedAt: null,
    slotMinutes,
  };
}

/** The front desk's "Call next": checked-in priority members first, then by appointment time. */
export function nextToCall(day: Appointment[]): Appointment | undefined {
  const arrived = day.filter((a) => a.status === 'checked_in' && !a.calledAt);
  return arrived.find((a) => a.priority) ?? arrived[0];
}
