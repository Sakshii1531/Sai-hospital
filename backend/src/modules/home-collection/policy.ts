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
export const NEEDS_NEW_TIME: BookingStatus[] = [
  'reschedule_required',
  'collection_failed',
  'recollection_required',
];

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
  'status' | 'startsAt' | 'paidAmount' | 'refundedAmount' | 'rescheduleCount' | 'failure' | 'pricing'
>;

/** The visit failed for a reason on the hospital's side (sample not drawn, other): never charged to the patient. */
export const hospitalSideFailure = (b: Pick<HomeCollectionBooking, 'status' | 'failure'>) =>
  b.status === 'collection_failed' && !PATIENT_SIDE_FAILURES.includes(b.failure?.reason ?? 'other');

/** The technician went for nothing, for a reason on the patient's side: the home-visit fee is kept. */
export const missedByPatient = (b: Pick<HomeCollectionBooking, 'failure'>) =>
  Boolean(b.failure && PATIENT_SIDE_FAILURES.includes(b.failure.reason));

/** The home-visit fee on the bill: the collection charge and the tax on it. */
export const visitFeeOf = (p: Pick<HomeCollectionBooking['pricing'], 'collectionCharge' | 'taxPercent'>) =>
  p.collectionCharge + Math.round((p.collectionCharge * p.taxPercent) / 100);

/** Why part of the money is kept on cancelling: one fee, never two. */
export type CancelFeeReason = 'missed_visit' | 'late_cancellation';

/**
 * What the patient may do, and what cancelling gives back. Only one fee is ever kept:
 * - the hospital's side of the problem (new holiday, technician leave, sample not drawn): nothing;
 * - a visit missed on the patient's side (not home, refused, not fasting): the home-visit fee, as
 *   the technician went (the late-cancellation fee if the visit was free); the tests never done
 *   are refunded;
 * - otherwise the late-cancellation fee, inside the cut-off.
 */
export function patientPolicy(b: PolicyBooking, s: ResolvedSettings, now = new Date()) {
  const hoursBefore = (b.startsAt.getTime() - now.getTime()) / 3_600_000;
  const canCancel = PATIENT_CANCELLABLE.includes(b.status);
  const hospitalSide = b.status === 'reschedule_required' || hospitalSideFailure(b);
  const patientFailed = b.status === 'collection_failed' && !hospitalSide;
  const refundable = Math.max(b.paidAmount - b.refundedAmount, 0);
  const late = cancellationRefund({
    paid: b.paidAmount,
    alreadyRefunded: b.refundedAmount,
    hoursBefore: hospitalSide ? Infinity : patientFailed ? 0 : hoursBefore,
    freeCancellationHours: s.freeCancellationHours,
    lateFeePercent: s.lateCancellationFeePercent,
  });
  const visitFee = visitFeeOf(b.pricing);
  const cancelRefund = !canCancel
    ? 0
    : patientFailed && visitFee > 0
      ? Math.max(refundable - visitFee, 0)
      : late;
  const cancelFee = canCancel ? refundable - cancelRefund : 0;
  const cancelFeeReason: CancelFeeReason | undefined =
    cancelFee > 0 ? (patientFailed && visitFee > 0 ? 'missed_visit' : 'late_cancellation') : undefined;
  const canReschedule =
    NEEDS_NEW_TIME.includes(b.status) ||
    (VOLUNTARY_RESCHEDULE.includes(b.status) &&
      hoursBefore >= s.rescheduleCutoffHours &&
      b.rescheduleCount < s.maxReschedules);
  return { canCancel, canReschedule, cancelRefund, cancelFee, cancelFeeReason, hoursBefore };
}
