import type { BookingStatus, FailureReason, HomeCollectionBooking } from './booking.model.js';
import { cancellationRefund } from './pricing.js';
import type { ResolvedSettings } from './settings.service.js';

/** Before the technician leaves: the patient can still call it off. */
export const PATIENT_CANCELLABLE: BookingStatus[] = [
  'pending_payment',
  'confirmed',
  'approved',
  'assigned',
  'reschedule_required',
  'collection_failed',
];

/** Statuses where the patient picks a time because the hospital asked them to (no limits apply). */
export const NEEDS_NEW_TIME: BookingStatus[] = ['reschedule_required', 'collection_failed', 'recollection_required'];

/** Ordinary changes of plan, limited by the cut-off and the number of changes. */
export const VOLUNTARY_RESCHEDULE: BookingStatus[] = ['confirmed', 'approved', 'assigned'];

/** A failed visit that was the patient's doing: late-cancellation rules apply. */
const PATIENT_SIDE_FAILURES: FailureReason[] = [
  'patient_unavailable',
  'incorrect_address',
  'patient_refused',
  'fasting_not_followed',
];

type PolicyBooking = Pick<
  HomeCollectionBooking,
  'status' | 'startsAt' | 'paidAmount' | 'refundedAmount' | 'rescheduleCount' | 'failure'
>;

export function patientPolicy(b: PolicyBooking, s: ResolvedSettings, now = new Date()) {
  const hoursBefore = (b.startsAt.getTime() - now.getTime()) / 3_600_000;
  const canCancel = PATIENT_CANCELLABLE.includes(b.status);
  // The hospital's side of the problem: everything back.
  const hospitalSide =
    b.status === 'reschedule_required' ||
    (b.status === 'collection_failed' && !PATIENT_SIDE_FAILURES.includes(b.failure?.reason ?? 'other'));
  const patientFailed = b.status === 'collection_failed' && !hospitalSide;
  const cancelRefund = !canCancel
    ? 0
    : cancellationRefund({
        paid: b.paidAmount,
        alreadyRefunded: b.refundedAmount,
        hoursBefore: hospitalSide ? Infinity : patientFailed ? 0 : hoursBefore,
        freeCancellationHours: s.freeCancellationHours,
        lateFeePercent: s.lateCancellationFeePercent,
      });
  const canReschedule =
    NEEDS_NEW_TIME.includes(b.status) ||
    (VOLUNTARY_RESCHEDULE.includes(b.status) &&
      hoursBefore >= s.rescheduleCutoffHours &&
      b.rescheduleCount < s.maxReschedules);
  return { canCancel, canReschedule, cancelRefund, hoursBefore };
}
