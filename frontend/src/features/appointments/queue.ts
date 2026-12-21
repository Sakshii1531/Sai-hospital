import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { appointmentKeys, useQueueStatus } from './api';

/** Whether a visit has a live queue to follow: a clinic visit, booked or checked in, today. */
export const isLiveToday = (a: Pick<Appointment, 'date' | 'status'> & Partial<Pick<Appointment, 'mode'>>) =>
  a.mode !== 'home_visit' &&
  a.date === hospitalToday() &&
  (a.status === 'booked' || a.status === 'checked_in');

/**
 * The visit with what the live queue knows since the list was loaded: called in, finished, or
 * missed. The queue is asked every 30 seconds, the list is not, and the two must not contradict
 * each other.
 */
export function useLiveVisit(a: Appointment): Appointment {
  const q = useQueueStatus(a.id, { enabled: isLiveToday(a) }).data;
  const queryClient = useQueryClient();
  const live = liveOf(a, q);
  // Checked in, called, finished or missed since the list was loaded: load it again, so what it
  // offers (reschedule, cancel, pay) and how long a missed visit stays valid are as they are now.
  const moved = live.status !== a.status;
  useEffect(() => {
    if (!moved) return;
    void queryClient.invalidateQueries({ queryKey: [...appointmentKeys.all, 'mine'] });
    void queryClient.invalidateQueries({ queryKey: ['bookings'] });
  }, [moved, queryClient]);
  return live;
}

function liveOf(a: Appointment, q: ReturnType<typeof useQueueStatus>['data']): Appointment {
  if (!q || !isLiveToday(a)) return a;
  if (q.phase === 'missed') return { ...a, status: 'missed' };
  if (q.phase === 'done') return { ...a, status: 'completed' };
  if (q.phase === 'your_turn') return { ...a, status: 'checked_in', calledAt: q.startedAt ?? a.calledAt };
  return q.checkedIn ? { ...a, status: 'checked_in' } : a;
}
