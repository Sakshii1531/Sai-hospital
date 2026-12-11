import { CalendarCheck, CircleCheck, CircleX, Clock, Hourglass, UserX, type LucideIcon } from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, AppointmentStatus, Schemas } from '@/types/api';

export const APPOINTMENT_STATUS: Record<
  AppointmentStatus,
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  pending_payment: { label: 'Awaiting payment', tone: 'warning', icon: Clock },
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
  status: Schemas['UpdateAppointmentStatusRequest']['status'];
  label: string;
  /** What the action does, shown on hover. */
  hint: string;
  /** Set when the action exists for this status but its time hasn't come (or has passed). */
  blockedReason?: string;
  /** Destructive or minor actions are shown quieter. */
  quiet?: boolean;
}

/** "Wed, 9 Dec" */
const shortDay = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * The status changes the front desk can make on an appointment right now, each with a hint.
 * Mirrors the API's transitions and timing rules (check-in from the appointment day until
 * `checkInUntil`, the hospital's validity period; no-show after the appointment time; undoing a
 * no-show while the booking is valid); the API has the final word.
 */
export function appointmentActions(
  a: Pick<Appointment, 'status' | 'date' | 'time' | 'startsAt' | 'checkInUntil'> & Partial<Pick<Appointment, 'mode'>>,
  now = new Date(),
  today = hospitalToday(),
): AppointmentAction[] {
  // Video consultations are run online (Video consultations), not by the front desk.
  if (a.mode === 'video') return [];
  const when = `${formatTimeOfDay(a.time)}, ${formatDate(a.date, { day: 'numeric', month: 'short' })}`;
  const day = shortDay(a.date);
  const lastDay = a.checkInUntil ?? a.date;
  const expired = lastDay < today;
  switch (a.status) {
    case 'booked':
      return [
        {
          status: 'checked_in',
          label: 'Check in',
          hint:
            a.date < today
              ? `Missed their slot on ${day}; the booking is valid until ${shortDay(lastDay)}. Checks them in and adds them to today's queue.`
              : 'The patient has arrived. Adds them to the waiting queue for the doctor.',
          ...(a.date > today
            ? { blockedReason: `Check-in opens on the appointment day (${day}).` }
            : expired && {
                blockedReason:
                  lastDay === a.date
                    ? `This booking was for ${day} only. Book a new appointment.`
                    : `This booking expired on ${shortDay(lastDay)}. Book a new appointment.`,
              }),
        },
        {
          status: 'no_show',
          label: 'No-show',
          quiet: true,
          hint: 'The patient did not turn up. Closes the booking; no payment is collected. Can be undone while the booking is valid if they arrive late.',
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
          ...(expired && {
            blockedReason:
              lastDay === a.date
                ? 'A no-show can only be undone on the appointment day.'
                : `A no-show can only be undone until ${shortDay(lastDay)}, while the booking is valid.`,
          }),
        },
      ];
    default:
      return [];
  }
}
