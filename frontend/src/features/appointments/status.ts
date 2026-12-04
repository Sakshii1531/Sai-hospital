import { CalendarCheck, CircleCheck, CircleX, Hourglass, UserX, type LucideIcon } from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, AppointmentStatus } from '@/types/api';

export const APPOINTMENT_STATUS: Record<
  AppointmentStatus,
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  booked: { label: 'Booked', tone: 'info', icon: CalendarCheck },
  checked_in: { label: 'Waiting', tone: 'warning', icon: Hourglass },
  completed: { label: 'Completed', tone: 'success', icon: CircleCheck },
  cancelled: { label: 'Cancelled', tone: 'danger', icon: CircleX },
  no_show: { label: 'No-show', tone: 'neutral', icon: UserX },
};

export const APPOINTMENT_STATUS_OPTIONS = Object.entries(APPOINTMENT_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

export interface AppointmentAction {
  status: AppointmentStatus;
  label: string;
  /** What the action does, shown on hover. */
  hint: string;
  /** Set when the action exists for this status but its time hasn't come (or has passed). */
  blockedReason?: string;
  /** Destructive or minor actions are shown quieter. */
  quiet?: boolean;
}

/**
 * The status changes the front desk can make on an appointment right now, each with a hint.
 * Mirrors the API's transitions and timing rules (check-in on the day, no-show after the
 * appointment time, undoing a no-show until the day ends); the API has the final word.
 */
export function appointmentActions(
  a: Pick<Appointment, 'status' | 'date' | 'time' | 'startsAt'>,
  now = new Date(),
  today = hospitalToday(),
): AppointmentAction[] {
  const when = `${formatTimeOfDay(a.time)}, ${formatDate(a.date, { day: 'numeric', month: 'short' })}`;
  const day = formatDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' });
  switch (a.status) {
    case 'booked':
      return [
        {
          status: 'checked_in',
          label: 'Check in',
          hint: 'The patient has arrived. Adds them to the waiting queue for the doctor.',
          ...(a.date > today && { blockedReason: `Check-in opens on the appointment day (${day}).` }),
        },
        {
          status: 'no_show',
          label: 'No-show',
          quiet: true,
          hint: 'The patient did not turn up. Closes the booking; no payment is collected. Can be undone today if they arrive late.',
          ...(new Date(a.startsAt) > now && {
            blockedReason: `Available after the appointment time (${when}), if the patient has not arrived.`,
          }),
        },
        {
          status: 'cancelled',
          label: 'Cancel',
          quiet: true,
          hint: 'Cancels the booking and frees the slot for other patients.',
        },
      ];
    case 'checked_in':
      return [
        { status: 'completed', label: 'Complete', hint: 'The consultation is over. Closes the visit.' },
        {
          status: 'cancelled',
          label: 'Cancel',
          quiet: true,
          hint: 'Cancels the visit (for example, the patient left before being seen).',
        },
      ];
    case 'no_show':
      return [
        {
          status: 'booked',
          label: 'Undo no-show',
          quiet: true,
          hint: 'Marked by mistake, or the patient arrived late? Puts the booking back so you can check them in.',
          ...(a.date < today && { blockedReason: 'A no-show can only be undone on the appointment day.' }),
        },
      ];
    default:
      return [];
  }
}
