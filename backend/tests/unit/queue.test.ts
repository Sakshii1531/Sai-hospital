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
    ...o,
  }) as Appointment;

const opts = { slotMinutes: 15, now, today };

describe('live queue', () => {
  it('counts only uncalled, earlier visits as ahead, and expects the later of slot time and queue', () => {
    const served = visit({ startsAt: at(-45), status: 'checked_in', calledAt: at(-5) });
    const done = visit({ startsAt: at(-30), status: 'completed', calledAt: at(-20) });
    const gone = visit({ startsAt: at(-20), status: 'no_show' });
    const waiting = visit({ startsAt: at(-15), status: 'checked_in' });
    const me = visit({ startsAt: at(-10) });
    const later = visit({ startsAt: at(30) });
    const day = [served, done, gone, waiting, me, later];

    const status = queueStatus(me, day, opts);
    expect(status).toMatchObject({ phase: 'waiting', ahead: 1, nowServingToken: served.token });
    // 1 ahead + 1 with the doctor = 30 minutes
    expect(status.expectedAt).toBe(at(30).toISOString());
    // 2 ahead + 1 with the doctor = 45 minutes, later than its 30-minute slot
    expect(queueStatus(later, day, opts).expectedAt).toBe(at(45).toISOString());
    // A slot later than the queue estimate wins
    expect(queueStatus(visit({ startsAt: at(120) }), day, opts).expectedAt).toBe(at(120).toISOString());
  });

  it('reports your turn, done, closed and upcoming', () => {
    const called = visit({ status: 'checked_in', calledAt: at(-1) });
    expect(queueStatus(called, [called], opts).phase).toBe('your_turn');
    expect(queueStatus(visit({ status: 'completed' }), [], opts).phase).toBe('done');
    expect(queueStatus(visit({ status: 'cancelled' }), [], opts).phase).toBe('closed');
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
