import { describe, expect, it } from 'vitest';

import {
  bookingStatus,
  isClosed,
  labProgress,
  visitProgress,
  type Progress,
} from '../../src/modules/bookings/booking.status.js';

const today = '2026-12-14';

describe('combined booking status', () => {
  it('follows the visit, with its days of grace', () => {
    const at = (status: Parameters<typeof visitProgress>[0]['status'], date = today, checkInUntil?: string) =>
      visitProgress({ status, date, checkInUntil }, today);
    expect(at('booked')).toBe('pending');
    expect(at('booked', '2026-12-13', '2026-12-15')).toBe('pending');
    expect(at('booked', '2026-12-13', '2026-12-13')).toBe('dropped');
    expect(at('checked_in')).toBe('active');
    expect(at('checked_in', '2026-12-13')).toBe('dropped');
    expect(at('completed', '2026-12-01')).toBe('finished');
    expect(at('cancelled')).toBe('dropped');
    expect(at('no_show')).toBe('dropped');
  });

  it('follows the lab tests, which can be given late', () => {
    const at = (status: Parameters<typeof labProgress>[0]['status'], date = today, ticketDate?: string) =>
      labProgress({ status, date, ticketDate }, today);
    expect(at('ordered')).toBe('pending');
    expect(at('ordered', '2026-12-01')).toBe('pending');
    expect(at('ordered', '2026-11-01')).toBe('dropped');
    expect(at('ordered', '2026-12-10', today)).toBe('active');
    expect(at('sample_collected')).toBe('active');
    expect(at('processing', '2026-01-01')).toBe('active');
    expect(at('report_ready')).toBe('finished');
    expect(at('cancelled')).toBe('dropped');
  });

  it('stays open until neither part has anything left to happen, in either order', () => {
    const cases: [Progress, Progress, string][] = [
      ['pending', 'pending', 'upcoming'],
      ['active', 'pending', 'in_progress'],
      ['active', 'active', 'in_progress'],
      ['finished', 'pending', 'partly_done'],
      ['finished', 'active', 'partly_done'],
      ['dropped', 'pending', 'partly_cancelled'],
      ['dropped', 'active', 'in_progress'],
      ['finished', 'finished', 'completed'],
      ['finished', 'dropped', 'completed'],
      ['dropped', 'dropped', 'cancelled'],
    ];
    for (const [a, b, status] of cases) {
      expect(bookingStatus([a, b]), `${a} + ${b}`).toBe(status);
      expect(bookingStatus([b, a]), `${b} + ${a}`).toBe(status);
      expect(isClosed(bookingStatus([a, b]))).toBe(![a, b].some((p) => p === 'pending' || p === 'active'));
    }
  });
});
