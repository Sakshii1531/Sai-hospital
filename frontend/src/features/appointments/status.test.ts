import { describe, expect, it } from 'vitest';

import { appointmentActions } from './status';

// 7 Dec 2026, 10:00 IST
const appointment = { date: '2026-12-07', time: '10:00', startsAt: '2026-12-07T04:30:00.000Z' };
const blocked = (list: ReturnType<typeof appointmentActions>) =>
  Object.fromEntries(list.map((a) => [a.status, a.blockedReason ?? null]));

describe('appointmentActions', () => {
  it('blocks check-in and no-show before the appointment', () => {
    const actions = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-04T10:00:00Z'),
      '2026-12-04',
    );
    expect(blocked(actions)).toEqual({
      checked_in: expect.stringContaining('appointment day'),
      no_show: expect.stringContaining('after the appointment time'),
      cancelled: null,
    });
  });

  it('allows check-in on the day, and no-show once the time has passed', () => {
    const beforeTime = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-07T04:00:00Z'),
      '2026-12-07',
    );
    expect(blocked(beforeTime)).toMatchObject({ checked_in: null, no_show: expect.any(String) });
    const afterTime = appointmentActions(
      { ...appointment, status: 'booked' },
      new Date('2026-12-07T05:00:00Z'),
      '2026-12-07',
    );
    expect(blocked(afterTime)).toMatchObject({ checked_in: null, no_show: null });
  });

  it('lets a no-show be undone only on the day', () => {
    const sameDay = appointmentActions(
      { ...appointment, status: 'no_show' },
      new Date('2026-12-07T06:00:00Z'),
      '2026-12-07',
    );
    expect(sameDay.map((a) => [a.label, a.blockedReason])).toEqual([['Undo no-show', undefined]]);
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
    for (const status of ['booked', 'checked_in', 'no_show'] as const)
      for (const action of appointmentActions({ ...appointment, status }))
        expect(action.hint.length).toBeGreaterThan(20);
  });
});
