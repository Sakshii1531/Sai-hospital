import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

/** Whether a visit has a live queue to follow: booked or checked in, today. */
export const isLiveToday = (a: Pick<Appointment, 'date' | 'status'>) =>
  a.date === hospitalToday() && (a.status === 'booked' || a.status === 'checked_in');
