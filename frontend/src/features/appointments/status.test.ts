import { describe, expect, it } from 'vitest';

import { appointmentActions, appointmentStatus } from './status';

// 7 Dec 2026, 10:00 IST
const appointment = { date: '2026-12-07', time: '10:00', startsAt: '2026-12-07T04:30:00.000Z' };
const blocked = (list: ReturnType<typeof appointmentActions>) =>
  Object.fromEntries(list.map((a) => [a.status, a.blockedReason ?? null]));

describe('appointmentActions', () => {
  it('blocks check-in and “did not come” before the appointment', () => {
    const actions = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-04T10:00:00Z'),
      '2026-12-04',
    );
    expect(blocked(actions)).toEqual({
      checked_in: expect.stringContaining('appointment day'),
      missed: expect.stringContaining('after the appointment time'),
      cancelled: null,
    });
  });

  it('allows check-in on the day, and “did not come” (missed) once the time has passed', () => {
    const beforeTime = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-07T04:00:00Z'),
      '2026-12-07',
    );
    expect(blocked(beforeTime)).toMatchObject({ checked_in: null, missed: expect.any(String) });
    const afterTime = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-07T05:00:00Z'),
      '2026-12-07',
    );
    expect(blocked(afterTime)).toMatchObject({ checked_in: null, missed: null });
    expect(afterTime.find((a) => a.status === 'missed')?.hint).toMatch(/lets the slot go/);
  });

  it('checks a missed patient in as a walk-in while the booking is valid, and never after', () => {
    const missed = { ...appointment, status: 'missed' as const, checkInUntil: '2026-12-09' };
    const onDay8 = appointmentActions(missed, new Date('2026-12-08T06:00:00Z'), '2026-12-08');
    expect(onDay8.map((a) => [a.status, a.blockedReason ?? null])).toEqual([
      ['checked_in', null],
      ['cancelled', null],
    ]);
    expect(onDay8[0]?.hint).toMatch(
      /walk-in.*today's queue.*nobody else's time changes.*Valid until Wed, 9 Dec/,
    );
    const onDay10 = appointmentActions(missed, new Date('2026-12-10T06:00:00Z'), '2026-12-10');
    expect(blocked(onDay10).checked_in).toMatch(/expired on Wed, 9 Dec/);
    // Expired: nothing left to do.
    expect(appointmentActions({ ...appointment, status: 'expired' })).toEqual([]);
  });

  it('lets a no-show be undone only on the day', () => {
    const sameDay = appointmentActions(
      { ...appointment, status: 'no_show' },
      new Date('2026-12-07T06:00:00Z'),
      '2026-12-07',
    );
    expect(sameDay.map((a) => [a.label, a.blockedReason])).toEqual([['Undo “Did not come”', undefined]]);
    const later = appointmentActions(
      { ...appointment, status: 'no_show' },
      new Date('2026-12-08T06:00:00Z'),
      '2026-12-08',
    );
    expect(later[0]?.blockedReason).toMatch(/appointment day/);
  });

  it('allows a late check-in until the booking expires', () => {
    const valid = { ...appointment, status: 'booked' as const, checkInUntil: '2026-12-09' };
    const onDay9 = appointmentActions(valid, new Date('2026-12-09T06:00:00Z'), '2026-12-09');
    expect(blocked(onDay9).checked_in).toBeNull();
    expect(onDay9[0]?.hint).toMatch(/today's queue/);
    const onDay10 = appointmentActions(valid, new Date('2026-12-10T06:00:00Z'), '2026-12-10');
    expect(blocked(onDay10).checked_in).toMatch(/expired/);
    // Same-day only (no validity days)
    const nextDay = appointmentActions(
      { ...appointment, status: 'booked', checkInUntil: '2026-12-07' },
      new Date('2026-12-08T06:00:00Z'),
      '2026-12-08',
    );
    expect(blocked(nextDay).checked_in).toMatch(/only/);
    // A no-show can be undone while the booking is valid
    const noShow = appointmentActions(
      { ...appointment, status: 'no_show', checkInUntil: '2026-12-09' },
      new Date('2026-12-09T06:00:00Z'),
      '2026-12-09',
    );
    expect(noShow[0]?.blockedReason).toBeUndefined();
  });

  it('every action explains itself', () => {
    for (const status of ['booked', 'checked_in', 'missed', 'no_show'] as const)
      for (const action of appointmentActions({ ...appointment, status }))
        expect(action.hint.length).toBeGreaterThan(20);
  });
});

describe('appointmentStatus', () => {
  it('tells a checked-in patient who waits from one who is with the doctor', () => {
    const label = (o: object) =>
      appointmentStatus(
        { status: 'checked_in', mode: 'in_person', date: '2026-12-14', ...o },
        false,
        '2026-12-14',
      ).label;
    expect(label({})).toBe('Waiting');
    expect(label({ calledAt: '2026-12-14T07:13:00Z' })).toBe('With doctor');
    expect(label({ status: 'completed', calledAt: '2026-12-14T07:13:00Z' })).toBe('Completed');
    expect(label({ date: '2026-12-07' })).toBe('Not closed');
    expect(label({ status: 'no_show', mode: 'video' })).toBe('Did not join');
    expect(label({ status: 'missed' })).toBe('Missed');
    expect(label({ status: 'expired' })).toBe('Expired');
  });
});
