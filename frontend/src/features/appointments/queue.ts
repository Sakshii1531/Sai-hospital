import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { useQueueStatus } from './api';

/** Whether a visit has a live queue to follow: booked or checked in, today. */
export const isLiveToday = (a: Pick<Appointment, 'date' | 'status'>) =>
  a.date === hospitalToday() && (a.status === 'booked' || a.status === 'checked_in');

/**
 * The visit with what the live queue knows since the list was loaded: called in, or finished. The
 * queue is asked every 30 seconds, the list is not, and the two must not contradict each other.
 */
export function useLiveVisit(a: Appointment): Appointment {
  const q = useQueueStatus(a.id, { enabled: isLiveToday(a) }).data;
  if (!q || !isLiveToday(a)) return a;
  if (q.phase === 'done') return { ...a, status: 'completed' };
  if (q.phase === 'your_turn') return { ...a, status: 'checked_in', calledAt: q.startedAt ?? a.calledAt };
  return q.checkedIn ? { ...a, status: 'checked_in' } : a;
}
