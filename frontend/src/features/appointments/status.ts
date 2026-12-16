import {
  CalendarCheck,
  CalendarClock,
  CalendarX2,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  Hourglass,
  Stethoscope,
  UserX,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, AppointmentStatus, Schemas } from '@/types/api';

interface StatusDisplay {
  label: string;
  tone: BadgeTone;
  icon: LucideIcon;
  /** What it means, for staff. */
  hint: string;
}

export const APPOINTMENT_STATUS: Record<AppointmentStatus, StatusDisplay> = {
  pending_payment: {
    label: 'Awaiting payment',
    tone: 'warning',
    icon: Clock,
    hint: 'The slot is held while the patient pays online. It is booked once the payment comes in.',
  },
  booked: {
    label: 'Booked',
    tone: 'info',
    icon: CalendarCheck,
    hint: 'Confirmed. The patient has not arrived yet.',
  },
  checked_in: {
    label: 'Waiting',
    tone: 'warning',
    icon: Hourglass,
    hint: 'The patient has arrived and is waiting for the doctor.',
  },
  completed: {
    label: 'Completed',
    tone: 'success',
    icon: CircleCheck,
    hint: 'The doctor has seen the patient.',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'neutral',
    icon: CircleX,
    hint: 'The appointment was cancelled and will not take place.',
  },
  missed: {
    label: 'Missed',
    tone: 'danger',
    icon: CalendarClock,
    hint: 'The patient did not check in in time, so the slot was let go. The booking can still be used until its last valid day: for a new time, or as a walk-in.',
  },
  expired: {
    label: 'Expired',
    tone: 'neutral',
    icon: CalendarX2,
    hint: 'Missed, and not used before its last valid day. The booking is closed.',
  },
  no_show: {
    label: 'Did not come',
    tone: 'danger',
    icon: UserX,
    hint: 'The patient did not come for the visit, so it did not take place.',
  },
};

/** How a status differs for an online video consultation. */
const VIDEO_STATUS: Partial<Record<AppointmentStatus, Partial<StatusDisplay>>> = {
  booked: { hint: 'Confirmed. The video call has not taken place yet.' },
  completed: { hint: 'The video call took place.' },
  no_show: {
    label: 'Did not join',
    hint: 'The patient did not join the video call, so it did not take place.',
  },
};

/**
 * "checked_in" covers a patient from their arrival until the visit is marked done. In words that is
 * three different things: waiting, in with the doctor (once called in), or never closed (the day
 * is over and nobody marked it done).
 */
function checkedInStatus(a: Pick<Appointment, 'calledAt' | 'date'>, today: string): Partial<StatusDisplay> {
  if (a.date < today)
    return {
      label: 'Not closed',
      tone: 'neutral',
      icon: CircleAlert,
      hint: 'The patient checked in, but the visit was never marked as completed.',
    };
  if (a.calledAt)
    return {
      label: 'With doctor',
      tone: 'success',
      icon: Stethoscope,
      hint: 'The patient was called in and is with the doctor now.',
    };
  return {};
}

/** What the wording of a status depends on. */
export type StatusSource = Pick<Appointment, 'status' | 'mode' | 'calledAt' | 'date'>;

/** A status in words: for staff, or (`forPatient`) as the patient reads about their own visit. */
export function appointmentStatus(
  a: StatusSource,
  forPatient = false,
  today = hospitalToday(),
): StatusDisplay {
  return {
    ...APPOINTMENT_STATUS[a.status],
    ...(a.status === 'checked_in' && checkedInStatus(a, today)),
    ...(a.mode === 'video' && VIDEO_STATUS[a.status]),
    ...(forPatient && a.status === 'no_show' && { label: 'Missed' }),
  };
}

export const APPOINTMENT_STATUS_OPTIONS = Object.entries(APPOINTMENT_STATUS).map(([value, { label }]) => ({
  value,
  label: value === 'no_show' ? 'Did not join (video)' : value === 'checked_in' ? 'Checked in' : label,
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
 * Mirrors the API's transitions and timing rules (check-in on the appointment day; "did not come"
 * (missed) after the appointment time; a missed visit checked in as a walk-in until `checkInUntil`,
 * its last valid day); the API has the final word.
 */
export function appointmentActions(
  a: Pick<Appointment, 'status' | 'date' | 'time' | 'startsAt' | 'checkInUntil'> &
    Partial<Pick<Appointment, 'mode'>>,
  now = new Date(),
  today = hospitalToday(),
): AppointmentAction[] {
  // Video consultations are run online (Video consultations), not by the front desk.
  // Home visits are run from the Home visits queue.
  if (a.mode === 'video' || a.mode === 'home_visit') return [];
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
          status: 'missed',
          label: 'Did not come',
          quiet: true,
          hint: "Marks the visit missed and lets the slot go (it happens by itself after the grace minutes). The booking stays valid for a new time, or a walk-in into that day's queue.",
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
    case 'missed':
      return [
        {
          status: 'checked_in',
          label: 'Check in',
          hint: `Missed their ${when} slot. Checks them in as a walk-in: they join today's queue now, and nobody else's time changes. Valid until ${shortDay(lastDay)}.`,
          ...(expired && {
            blockedReason: `This booking expired on ${shortDay(lastDay)}. Book a new appointment.`,
          }),
        },
        {
          status: 'cancelled',
          label: 'Cancel',
          quiet: true,
          hint: 'Closes the booking: it can no longer be used for a new time or a walk-in.',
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
          label: 'Undo “Did not come”',
          quiet: true,
          hint: 'Marked by mistake, or the patient arrived late? Puts the booking back so you can check them in.',
          ...(expired && {
            blockedReason:
              lastDay === a.date
                ? 'This can only be undone on the appointment day.'
                : `This can only be undone until ${shortDay(lastDay)}, while the booking is valid.`,
          }),
        },
      ];
    default:
      return [];
  }
}
