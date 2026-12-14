import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

/** Booking a cancelled or missed visit again: the same doctor and person, any day. */
export const rebookPath = (a: Appointment) => followUpPath({ ...a, followUpDate: undefined });

/** Booking the advised follow-up: the same doctor, on that day (or from today if it has passed). */
export function followUpPath(a: Appointment, today = hospitalToday()) {
  const params = new URLSearchParams({
    branchId: a.branch.id,
    departmentId: a.department.id,
    doctorId: a.doctor.id,
    ...(a.followUpDate && a.followUpDate > today && { date: a.followUpDate }),
    ...(a.forMember && { familyMemberId: a.forMember.id }),
    ...(a.mode === 'video' && { type: 'online' }),
  });
  return `/book-appointment?${params}`;
}
