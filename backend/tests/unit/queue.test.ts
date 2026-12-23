import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import type { Appointment } from '../../src/modules/appointments/appointment.model.js';
import { nextToCall, nowServing, queueStatus } from '../../src/modules/appointments/appointment.queue.js';

const today = '2026-12-07';
const now = new Date('2026-12-07T05:00:00Z'); // 10:30 IST
const at = (minutesFromNow: number) => new Date(now.getTime() + minutesFromNow * 60_000);

let token = 0;
const visit = (o: Partial<Appointment> = {}): Appointment =>
  ({
    _id: new Types.ObjectId(),
    date: today,
    token: ++token,
    startsAt: at(0),
    status: 'booked',
    priority: false,
    endsAt: new Date((o.startsAt ?? at(0)).getTime() + 15 * 60_000),
    ...o,
  }) as Appointment;

const opts = { slotMinutes: 15, graceMinutes: 15, now, today };

describe('live queue', () => {
  it('counts only uncalled, earlier visits as ahead, and expects the later of slot time and queue', () => {
    const served = visit({ startsAt: at(-45), status: 'checked_in', calledAt: at(-5) });
    const done = visit({ startsAt: at(-30), status: 'completed', calledAt: at(-20) });
    const gone = visit({ startsAt: at(-20), status: 'no_show' });
    const waiting = visit({ startsAt: at(-15), status: 'checked_in' });
    const me = visit({ startsAt: at(-10), status: 'checked_in' });
    const later = visit({ startsAt: at(30) });
    const day = [served, done, gone, waiting, me, later];

    const status = queueStatus(me, day, opts);
    expect(status).toMatchObject({ phase: 'waiting', ahead: 1, nowServingToken: served.token });
    // 1 ahead (15) + what is left of the current consultation (called in 5 of 15 minutes ago)
    expect(status.expectedAt).toBe(at(25).toISOString());
    expect(status).toMatchObject({ slotMinutes: 15, startedAt: null });
    // 2 ahead: later than its 30-minute slot
    expect(queueStatus(later, day, opts).expectedAt).toBe(at(40).toISOString());
    // The current one runs over: nothing more is added for them
    const overrun = [{ ...served, calledAt: at(-40) }, waiting, me];
    expect(queueStatus(me, overrun, opts).expectedAt).toBe(at(15).toISOString());
    // A slot later than the queue estimate wins
    expect(queueStatus(visit({ startsAt: at(120) }), day, opts).expectedAt).toBe(at(120).toISOString());
  });

  it('never holds anyone up for a booked patient whose time has passed without checking in', () => {
    const neverCame = visit({ startsAt: at(-120) });
    const justLate = visit({ startsAt: at(-5) }); // still in the grace minutes, but not here
    const missed = visit({ startsAt: at(-40), status: 'missed' });
    const arrivedLate = visit({ startsAt: at(-110), status: 'checked_in' });
    const me = visit({ startsAt: at(-1), status: 'checked_in' });
    expect(queueStatus(me, [neverCame, missed, justLate, me], opts)).toMatchObject({ ahead: 0 });
    expect(queueStatus(me, [neverCame, arrivedLate, justLate, me], opts).ahead).toBe(1);
    // Whoever is due later but not late yet still counts.
    const comingSoon = visit({ startsAt: at(10) });
    const after = visit({ startsAt: at(20), status: 'checked_in' });
    expect(queueStatus(after, [justLate, comingSoon, after], opts).ahead).toBe(1);
  });

  it('gives a late patient who has not checked in a deadline, not an estimate that slides with the clock', () => {
    const late = visit({ startsAt: at(-7) }); // 5:30 slot, now 5:37
    const status = queueStatus(late, [late], opts);
    expect(status).toMatchObject({ phase: 'waiting', checkedIn: false, expectedAt: null });
    expect(status.checkInBy).toBe(at(8).toISOString()); // slot + 15 grace minutes
    // A minute later: the same deadline, still no estimate.
    const later = queueStatus(late, [late], { ...opts, now: at(1) });
    expect(later).toMatchObject({ expectedAt: null, checkInBy: at(8).toISOString() });

    // Before the time: an estimate, and the deadline too.
    const early = visit({ startsAt: at(30) });
    expect(queueStatus(early, [early], opts)).toMatchObject({
      expectedAt: at(30).toISOString(),
      checkInBy: at(45).toISOString(),
    });
    // Checked in (even late): an estimate, no deadline.
    const arrived = visit({ startsAt: at(-7), status: 'checked_in' });
    expect(queueStatus(arrived, [arrived], opts)).toMatchObject({
      checkInBy: null,
      expectedAt: now.toISOString(),
    });
  });

  it('reports your turn, done, closed and upcoming', () => {
    const called = visit({ status: 'checked_in', calledAt: at(-1) });
    expect(queueStatus(called, [called], opts)).toMatchObject({
      phase: 'your_turn',
      startedAt: at(-1).toISOString(),
      slotMinutes: 15,
    });
    expect(queueStatus(visit({ status: 'completed' }), [], opts).phase).toBe('done');
    expect(queueStatus(visit({ status: 'cancelled' }), [], opts).phase).toBe('closed');
    expect(queueStatus(visit({ status: 'missed' }), [], opts)).toMatchObject({
      phase: 'missed',
      checkInBy: null,
    });
    expect(queueStatus(visit({ status: 'expired' }), [], opts).phase).toBe('closed');
    expect(queueStatus(visit({ date: '2026-12-06' }), [], opts).phase).toBe('closed');
    expect(queueStatus(visit({ date: '2026-12-08' }), [], opts)).toMatchObject({
      phase: 'upcoming',
      ahead: null,
      expectedAt: null,
    });
  });

  it('serves the most recently called patient, and calls checked-in priority members first', () => {
    const a = visit({ status: 'checked_in', calledAt: at(-20) });
    const b = visit({ status: 'checked_in', calledAt: at(-2) });
    const c = visit({ status: 'completed', calledAt: at(-1) });
    expect(nowServing([a, b, c])).toBe(b);

    const early = visit({ status: 'checked_in', startsAt: at(-10) });
    const vip = visit({ status: 'checked_in', startsAt: at(5), priority: true });
    const notHere = visit({ status: 'booked', startsAt: at(-30), priority: true });
    expect(nextToCall([notHere, early, vip])).toBe(vip);
    expect(nextToCall([notHere, early])).toBe(early);
    expect(nextToCall([notHere])).toBeUndefined();
  });
});
