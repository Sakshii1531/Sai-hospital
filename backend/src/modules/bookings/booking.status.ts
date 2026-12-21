import type { AppointmentDto } from '../appointments/index.js';
import type { LabOrder } from '../lab-orders/index.js';

export const BOOKING_STATUSES = [
  'upcoming',
  'in_progress',
  'partly_done',
  'partly_cancelled',
  'completed',
  'cancelled',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Older orders without a validUntil: let go this many days after their date (the sweep expires them sooner). */
const LAB_VALID_DAYS = 30;

/** pending: still to come · active: under way · finished · dropped: cancelled or never attended. */
export type Progress = 'pending' | 'active' | 'finished' | 'dropped';

export function visitProgress(
  a: Pick<AppointmentDto, 'status' | 'date' | 'checkInUntil'>,
  today: string,
): Progress {
  if (a.status === 'completed') return 'finished';
  if (a.status === 'checked_in') return a.date < today ? 'dropped' : 'active';
  if (a.status === 'cancelled' || a.status === 'no_show' || a.status === 'expired') return 'dropped';
  // Missed but still valid: a new time can be picked, or the patient can walk in.
  return (a.checkInUntil ?? a.date) < today ? 'dropped' : 'pending';
}

export function labProgress(
  o: Pick<LabOrder, 'status' | 'date' | 'ticketDate' | 'validUntil'>,
  today: string,
): Progress {
  if (o.status === 'report_ready') return 'finished';
  if (o.status === 'cancelled' || o.status === 'expired') return 'dropped';
  if (o.status === 'pending_payment') return 'pending'; // waiting for its online payment
  if (o.status !== 'ordered' || o.ticketDate === today) return 'active';
  if (o.validUntil) return o.validUntil < today ? 'dropped' : 'pending';
  const daysLate = (Date.parse(today) - Date.parse(o.date)) / 86_400_000;
  return daysLate > LAB_VALID_DAYS ? 'dropped' : 'pending';
}

/** A doctor's home visit: under way once the doctor sets off. */
export function homeVisitProgress(status: string): Progress {
  if (status === 'completed') return 'finished';
  if (status === 'cancelled' || status === 'expired' || status === 'missed') return 'dropped';
  return status === 'on_the_way' || status === 'reached' ? 'active' : 'pending';
}

/** Tests collected at home: under way once the technician sets off, finished with every report. */
export function homeCollectionProgress(status: string): Progress {
  if (status === 'completed') return 'finished';
  // Moved to a lab visit: that lab order carries on, apart from this booking.
  if (['cancelled', 'rejected', 'expired', 'moved_to_lab'].includes(status)) return 'dropped';
  if (['pending_payment', 'confirmed', 'approved', 'assigned', 'reschedule_required'].includes(status))
    return 'pending';
  return 'active';
}

/** The booking as a whole: closed only when neither part has anything left to happen. */
export function bookingStatus(parts: Progress[]): BookingStatus {
  if (parts.every((p) => p === 'dropped')) return 'cancelled';
  const open = parts.some((p) => p === 'pending' || p === 'active');
  if (!open) return 'completed';
  if (parts.includes('finished')) return 'partly_done';
  if (parts.includes('active')) return 'in_progress';
  // One part cancelled (or its time let go unpaid), the other still to come: not simply "upcoming".
  return parts.includes('dropped') ? 'partly_cancelled' : 'upcoming';
}

export const isClosed = (status: BookingStatus) => status === 'completed' || status === 'cancelled';
