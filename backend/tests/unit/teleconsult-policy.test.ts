import { describe, expect, it } from 'vitest';

import type { Consultation } from '../../src/modules/teleconsult/teleconsult.model.js';
import {
  cancelDecision,
  DEFAULT_POLICY,
  dueAction,
  isOnline,
  joinProblem,
  joinWindow,
  ONLINE_WINDOW_MS,
  percentOf,
  rescheduleDecision,
  statusAfterJoin,
} from '../../src/modules/teleconsult/teleconsult.policy.js';

const policy = DEFAULT_POLICY; // hold 10, reminder 30, join opens 10 before, grace 15, full refund 24h, late 50%, missed 0%
const MIN = 60_000;
const HOUR = 60 * MIN;
const start = new Date('2027-01-10T05:00:00Z');
const end = new Date(start.getTime() + 20 * MIN);
const at = (offsetMs: number) => new Date(start.getTime() + offsetMs);

type C = Pick<
  Consultation,
  | 'status'
  | 'startsAt'
  | 'endsAt'
  | 'holdExpiresAt'
  | 'patientJoinedAt'
  | 'doctorJoinedAt'
  | 'reminderSentAt'
  | 'patientLastSeenAt'
  | 'doctorLastSeenAt'
  | 'freeReschedule'
  | 'refund'
>;
const consultation = (over: Partial<C> = {}): C => ({
  status: 'scheduled',
  startsAt: start,
  endsAt: end,
  freeReschedule: false,
  ...over,
});

describe('percentOf', () => {
  it('rounds refunds down to whole rupees', () => {
    expect(percentOf(799, 50)).toBe(399);
    expect(percentOf(800, 100)).toBe(800);
    expect(percentOf(800, 0)).toBe(0);
  });
});

describe('presence', () => {
  it('counts someone as online only within the heartbeat window', () => {
    const now = at(0);
    expect(isOnline(undefined, now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
    expect(isOnline(new Date(now.getTime() - ONLINE_WINDOW_MS), now)).toBe(true);
    expect(isOnline(new Date(now.getTime() - ONLINE_WINDOW_MS - 1), now)).toBe(false);
  });
});

describe('joining', () => {
  it('opens the room shortly before the start and closes it after the slot plus grace', () => {
    const { opensAt, closesAt } = joinWindow(consultation(), policy);
    expect(opensAt).toEqual(at(-10 * MIN));
    expect(closesAt).toEqual(new Date(end.getTime() + 15 * MIN));
  });

  it('refuses to join too early, and once the time has passed', () => {
    expect(joinProblem(consultation(), 'patient', at(-11 * MIN), policy)).toMatch(/You can join from/);
    expect(joinProblem(consultation(), 'patient', at(-10 * MIN), policy)).toBeUndefined();
    expect(joinProblem(consultation(), 'doctor', at(5 * MIN), policy)).toBeUndefined();
    expect(joinProblem(consultation(), 'patient', at(36 * MIN), policy)).toMatch(/passed/);
  });

  it('never lets anyone into unpaid, cancelled, missed or completed consultations', () => {
    for (const status of ['awaiting_payment', 'expired', 'cancelled', 'missed', 'completed'] as const) {
      expect(joinProblem(consultation({ status }), 'patient', at(0), policy)).toBeTruthy();
      expect(joinProblem(consultation({ status }), 'doctor', at(0), policy)).toBeTruthy();
    }
  });

  it('allows rejoining a call in progress at any time (after a disconnection)', () => {
    expect(
      joinProblem(consultation({ status: 'in_progress' }), 'patient', at(3 * HOUR), policy),
    ).toBeUndefined();
  });

  it('lets a late doctor in after "unavailable" only while the patient is still waiting', () => {
    const now = at(20 * MIN);
    const waitingPatient = consultation({
      status: 'doctor_unavailable',
      patientLastSeenAt: new Date(now.getTime() - 5_000),
    });
    expect(joinProblem(waitingPatient, 'doctor', now, policy)).toBeUndefined();
    expect(joinProblem(waitingPatient, 'patient', now, policy)).toMatch(/reschedule or cancel/);
    const patientLeft = consultation({ status: 'doctor_unavailable', patientLastSeenAt: null });
    expect(joinProblem(patientLeft, 'doctor', now, policy)).toMatch(/left/);
  });

  it('puts the patient in the waiting room until the doctor is there, then starts the call', () => {
    const now = at(0);
    expect(statusAfterJoin(consultation(), 'patient', now)).toBe('waiting');
    expect(statusAfterJoin(consultation({ doctorLastSeenAt: now }), 'patient', now)).toBe('in_progress');
    expect(statusAfterJoin(consultation({ status: 'waiting', patientLastSeenAt: now }), 'doctor', now)).toBe(
      'in_progress',
    );
    // The doctor arrives first: still waiting for the patient
    expect(statusAfterJoin(consultation(), 'doctor', now)).toBe('scheduled');
    // A stale heartbeat doesn't count as present
    const stale = new Date(now.getTime() - ONLINE_WINDOW_MS - 1);
    expect(
      statusAfterJoin(consultation({ status: 'waiting', patientLastSeenAt: stale }), 'doctor', now),
    ).toBe('waiting');
  });
});

describe('what the clock decides', () => {
  it('expires an unpaid hold only once it has run out', () => {
    const c = consultation({ status: 'awaiting_payment', holdExpiresAt: at(-HOUR) });
    expect(dueAction(c, at(-HOUR - 1), policy)).toBeNull();
    expect(dueAction(c, at(-HOUR), policy)).toBe('expire');
  });

  it('sends one reminder in the reminder window before the start', () => {
    expect(dueAction(consultation(), at(-31 * MIN), policy)).toBeNull();
    expect(dueAction(consultation(), at(-30 * MIN), policy)).toBe('remind');
    expect(dueAction(consultation({ reminderSentAt: at(-30 * MIN) }), at(-29 * MIN), policy)).toBeNull();
    // Not after the start (a booking made at the last minute gets no "starts soon" message late)
    expect(dueAction(consultation(), at(MIN), policy)).toBeNull();
  });

  it('marks the doctor unavailable after the patient waited the grace period', () => {
    const waiting = consultation({ status: 'waiting', patientJoinedAt: at(-5 * MIN) });
    expect(dueAction(waiting, at(14 * MIN), policy)).toBeNull();
    expect(dueAction(waiting, at(15 * MIN), policy)).toBe('doctor_unavailable');
    // Patient arrived late: the doctor still gets the full grace period from then
    const late = consultation({ status: 'waiting', patientJoinedAt: at(18 * MIN) });
    expect(dueAction(late, at(20 * MIN), policy)).toBeNull();
    expect(dueAction(late, at(33 * MIN), policy)).toBe('doctor_unavailable');
  });

  it('never leaves a patient waiting for ever when the two were never there together', () => {
    const waiting = consultation({ status: 'waiting', patientJoinedAt: at(2 * MIN) });
    // The doctor looked in early and left; the patient sits waiting: the grace period, then a way out.
    const lookedIn = { ...waiting, doctorJoinedAt: at(-5 * MIN) };
    const sitting = (now: Date) => ({ ...lookedIn, patientLastSeenAt: now });
    expect(dueAction(sitting(at(16 * MIN)), at(16 * MIN), policy)).toBeNull();
    expect(dueAction(sitting(at(17 * MIN)), at(17 * MIN), policy)).toBe('doctor_unavailable');
    // Not while the doctor is in the room (the call starts by itself then).
    expect(dueAction({ ...sitting(at(HOUR)), doctorLastSeenAt: at(HOUR) }, at(HOUR), policy)).toBeNull();
    // Both gone: decided once the time is over, by who came last and found nobody.
    expect(dueAction(lookedIn, at(34 * MIN), policy)).toBeNull();
    expect(dueAction(lookedIn, at(35 * MIN), policy)).toBe('doctor_unavailable');
    expect(dueAction({ ...waiting, doctorJoinedAt: at(10 * MIN) }, at(35 * MIN), policy)).toBe('missed');
  });

  it('marks the consultation missed when the patient never joined', () => {
    expect(dueAction(consultation(), at(34 * MIN), policy)).toBeNull(); // end (20) + grace (15) = 35
    expect(dueAction(consultation(), at(35 * MIN), policy)).toBe('missed');
    expect(dueAction(consultation({ patientJoinedAt: at(0) }), at(2 * HOUR), policy)).toBeNull();
  });

  it('leaves consultations in progress or over alone', () => {
    for (const status of [
      'in_progress',
      'completed',
      'cancelled',
      'missed',
      'expired',
      'doctor_unavailable',
    ] as const)
      expect(dueAction(consultation({ status }), at(10 * HOUR), policy)).toBeNull();
  });
});

describe('cancelling', () => {
  it('refunds patients in full well ahead, in part late, and not once started', () => {
    expect(cancelDecision(consultation(), 'patient', at(-24 * HOUR), policy)).toEqual({
      allowed: true,
      percent: 100,
    });
    expect(cancelDecision(consultation(), 'patient', at(-24 * HOUR + 1), policy)).toEqual({
      allowed: true,
      percent: 50,
    });
    expect(cancelDecision(consultation(), 'patient', at(-MIN), policy)).toEqual({
      allowed: true,
      percent: 50,
    });
    expect(cancelDecision(consultation(), 'patient', at(0), policy)).toMatchObject({ allowed: false });
    expect(cancelDecision(consultation({ status: 'waiting' }), 'patient', at(-MIN), policy)).toMatchObject({
      allowed: false,
    });
    expect(cancelDecision(consultation({ status: 'in_progress' }), 'patient', at(MIN), policy)).toMatchObject(
      { allowed: false },
    );
  });

  it('refunds in full when the doctor was unavailable, even after the start', () => {
    expect(
      cancelDecision(consultation({ status: 'doctor_unavailable' }), 'patient', at(HOUR), policy),
    ).toEqual({
      allowed: true,
      percent: 100,
    });
  });

  it('cancels an unpaid hold without a refund', () => {
    expect(
      cancelDecision(consultation({ status: 'awaiting_payment' }), 'patient', at(-HOUR), policy),
    ).toEqual({
      allowed: true,
      percent: 0,
    });
  });

  it('lets staff choose the share (clamped to 0–100), default full', () => {
    expect(cancelDecision(consultation(), 'staff', at(HOUR), policy)).toEqual({
      allowed: true,
      percent: 100,
    });
    expect(cancelDecision(consultation({ status: 'in_progress' }), 'staff', at(HOUR), policy, 30)).toEqual({
      allowed: true,
      percent: 30,
    });
    expect(cancelDecision(consultation(), 'staff', at(0), policy, 150).percent).toBe(100);
  });

  it('cannot cancel what is over', () => {
    for (const status of ['completed', 'cancelled', 'missed', 'expired'] as const)
      expect(cancelDecision(consultation({ status }), 'staff', at(0), policy)).toMatchObject({
        allowed: false,
      });
  });

  it('follows the hospital policy when it changes', () => {
    const strict = { ...policy, fullRefundHoursBefore: 48, lateCancelRefundPercent: 0 };
    expect(cancelDecision(consultation(), 'patient', at(-30 * HOUR), strict).percent).toBe(0);
  });
});

describe('rescheduling', () => {
  const decide = (c: C, by: 'patient' | 'staff', count: number, now: Date, p = policy) =>
    rescheduleDecision(c, by, count, 2, now, p);

  it('lets the patient move a future consultation up to the limit; each move counts', () => {
    expect(decide(consultation(), 'patient', 0, at(-HOUR))).toEqual({ allowed: true, counts: true });
    expect(decide(consultation(), 'patient', 2, at(-HOUR))).toMatchObject({ allowed: false });
    expect(decide(consultation(), 'patient', 0, at(0))).toMatchObject({ allowed: false });
    // Staff are not limited, and their moves don't count against the patient
    expect(decide(consultation(), 'staff', 5, at(HOUR))).toEqual({ allowed: true, counts: false });
  });

  it('moves are free (and uncounted) after the doctor was unavailable', () => {
    expect(decide(consultation({ status: 'doctor_unavailable' }), 'patient', 2, at(HOUR))).toEqual({
      allowed: true,
      counts: false,
    });
    expect(decide(consultation({ freeReschedule: true }), 'patient', 2, at(-HOUR))).toEqual({
      allowed: true,
      counts: false,
    });
  });

  it('a missed consultation can be moved within a week, unless it was refunded or the policy forbids it', () => {
    const missed = consultation({ status: 'missed' });
    expect(decide(missed, 'patient', 0, at(2 * 24 * HOUR))).toEqual({ allowed: true, counts: true });
    expect(decide(missed, 'patient', 0, at(8 * 24 * HOUR))).toMatchObject({ allowed: false });
    expect(decide(missed, 'patient', 0, at(HOUR), { ...policy, rescheduleAfterMissed: false })).toMatchObject(
      {
        allowed: false,
      },
    );
    const refunded = consultation({
      status: 'missed',
      refund: { amount: 400, percent: 50, status: 'processed', reason: 'x', requestedAt: at(0) },
    });
    expect(decide(refunded, 'staff', 0, at(HOUR))).toMatchObject({ allowed: false });
  });

  it('cannot move consultations that are running, unpaid or over', () => {
    for (const status of [
      'waiting',
      'in_progress',
      'awaiting_payment',
      'completed',
      'cancelled',
      'expired',
    ] as const)
      expect(decide(consultation({ status }), 'staff', 0, at(-HOUR))).toMatchObject({ allowed: false });
  });
});
