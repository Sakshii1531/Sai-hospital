/**
 * The rules of video consultations as pure functions (no database, no clock of their own), so
 * every edge case can be unit-tested. The service applies them.
 */
import { formatHospitalDate, hospitalTimeOf } from '../../core/time/hospital-time.js';
import type { Consultation, ConsultationStatus, Participant } from './teleconsult.model.js';

/** The hospital's policies (Admin › Video consultations › Settings). */
export interface TeleconsultPolicy {
  enabled: boolean;
  /** The closest to now a patient can book or move to: notice for the doctor, and time to pay. */
  minNoticeMinutes: number;
  /** How long a slot is held while the patient pays online. */
  paymentHoldMinutes: number;
  /** When the reminder goes out before the consultation. */
  reminderMinutesBefore: number;
  /** How early the patient (and doctor) can enter the room. */
  joinOpensMinutesBefore: number;
  /** How long the other side is waited for (after the start, or after the patient arrived). */
  graceMinutes: number;
  /** Cancelling at least this many hours before: full refund. */
  fullRefundHoursBefore: number;
  /** Cancelling later than that, but before the start: this share is refunded. */
  lateCancelRefundPercent: number;
  /** The patient never joined: this share is refunded. */
  missedRefundPercent: number;
  /** Whether a patient who missed (and got no refund) may move the consultation once. */
  rescheduleAfterMissed: boolean;
}

export const DEFAULT_POLICY: TeleconsultPolicy = {
  enabled: true,
  minNoticeMinutes: 30,
  paymentHoldMinutes: 10,
  reminderMinutesBefore: 30,
  joinOpensMinutesBefore: 10,
  graceMinutes: 15,
  fullRefundHoursBefore: 24,
  lateCancelRefundPercent: 50,
  missedRefundPercent: 0,
  rescheduleAfterMissed: true,
};

/** A participant counts as present while their app has polled the room this recently. */
export const ONLINE_WINDOW_MS = 20_000;

/** Patients may upload this many files (previous prescriptions, reports) per consultation. */
export const MAX_ATTACHMENTS = 5;

/** Unpaid holds one patient may have at a time (stops one person holding many slots). */
export const MAX_OPEN_HOLDS = 2;

/** A draft whose time ran out stays in the patient's list this long, unless they discard it or book again. */
export const EXPIRED_DRAFT_HOURS = 24;

/** A missed consultation can be moved for this many days after it. */
export const MISSED_RESCHEDULE_DAYS = 7;

/** The doctor can amend the prescription for this long after completing the consultation. */
export const PRESCRIPTION_EDIT_HOURS = 24;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Statuses that are over: nothing more happens in them (except refunds and history). */
export const FINAL_STATUSES: ConsultationStatus[] = ['expired', 'completed', 'missed', 'cancelled'];

/** Statuses in which the patient may still add or remove their files. */
export const ATTACHABLE_STATUSES: ConsultationStatus[] = [
  'awaiting_payment',
  'scheduled',
  'waiting',
  'in_progress',
  'doctor_unavailable',
];

export const percentOf = (amount: number, percent: number) => Math.floor((amount * percent) / 100);

export const isOnline = (lastSeen: Date | null | undefined, now: Date) =>
  Boolean(lastSeen && now.getTime() - lastSeen.getTime() <= ONLINE_WINDOW_MS);

// --- Joining ----------------------------------------------------------------------------------

export function joinWindow(c: Pick<Consultation, 'startsAt' | 'endsAt'>, policy: TeleconsultPolicy) {
  return {
    opensAt: new Date(c.startsAt.getTime() - policy.joinOpensMinutesBefore * MINUTE),
    /** The last moment a consultation that hasn't started can be entered. */
    closesAt: new Date(c.endsAt.getTime() + policy.graceMinutes * MINUTE),
  };
}

type JoinState = Pick<
  Consultation,
  'status' | 'startsAt' | 'endsAt' | 'patientLastSeenAt' | 'doctorLastSeenAt'
>;

/** Why `who` can't enter the room now, or undefined when they can. */
export function joinProblem(c: JoinState, who: Participant, now: Date, policy: TeleconsultPolicy) {
  const { opensAt, closesAt } = joinWindow(c, policy);
  switch (c.status) {
    case 'awaiting_payment':
      return 'Complete the payment to confirm this consultation first';
    case 'expired':
      return 'This booking expired because the payment was not completed';
    case 'cancelled':
      return 'This consultation was cancelled';
    case 'completed':
      return 'This consultation is completed';
    case 'missed':
      return 'This consultation was missed';
    case 'in_progress':
      return undefined; // rejoining after a disconnection is always allowed until it is completed
    case 'doctor_unavailable':
      // A late doctor may still take it while the patient is still in the waiting room.
      return who === 'doctor' && isOnline(c.patientLastSeenAt, now)
        ? undefined
        : who === 'doctor'
          ? 'The patient has left: they have been offered a new time or a refund'
          : 'The doctor is unavailable: reschedule or cancel for a full refund';
    case 'scheduled':
    case 'waiting':
      if (now < opensAt)
        return `You can join from ${hospitalTimeOf(opensAt)} on ${formatHospitalDate(opensAt)}`;
      // Once the patient waits, the doctor may still come; the sweep decides when to stop waiting.
      if (c.status === 'scheduled' && now > closesAt) return 'The time for this consultation has passed';
      return undefined;
  }
}

/** The status after `who` entered the room (the other side may or may not be present). */
export function statusAfterJoin(c: JoinState, who: Participant, now: Date): ConsultationStatus {
  const otherOnline = isOnline(who === 'patient' ? c.doctorLastSeenAt : c.patientLastSeenAt, now);
  if (c.status === 'in_progress') return 'in_progress';
  if (otherOnline) return 'in_progress';
  if (who === 'patient') return 'waiting';
  // The doctor arrived first: the consultation waits for the patient.
  return c.status === 'doctor_unavailable' ? 'doctor_unavailable' : c.status;
}

// --- Things that happen with time -----------------------------------------------------------

export type DueAction = 'expire' | 'remind' | 'doctor_unavailable' | 'missed';

type DueState = Pick<
  Consultation,
  | 'status'
  | 'startsAt'
  | 'endsAt'
  | 'holdExpiresAt'
  | 'patientJoinedAt'
  | 'patientLastSeenAt'
  | 'doctorJoinedAt'
  | 'doctorLastSeenAt'
  | 'reminderSentAt'
>;

/** What the clock says should happen to a consultation now, if anything. */
export function dueAction(c: DueState, now: Date, policy: TeleconsultPolicy): DueAction | null {
  const t = now.getTime();
  const grace = policy.graceMinutes * MINUTE;
  if (c.status === 'awaiting_payment') {
    return c.holdExpiresAt && c.holdExpiresAt.getTime() <= t ? 'expire' : null;
  }
  if (c.status === 'waiting' && !c.doctorJoinedAt) {
    // Wait `grace` after the start, and at least `grace` after a late patient arrived.
    const since = Math.max(c.startsAt.getTime(), c.patientJoinedAt?.getTime() ?? 0);
    return t >= since + grace ? 'doctor_unavailable' : null;
  }
  // Both came, but never at the same time (the call starts by itself when they are).
  if (c.status === 'waiting' && c.doctorJoinedAt && !isOnline(c.doctorLastSeenAt, now)) {
    const since = Math.max(
      c.startsAt.getTime(),
      c.patientJoinedAt?.getTime() ?? 0,
      c.doctorJoinedAt.getTime(),
      c.doctorLastSeenAt?.getTime() ?? 0,
    );
    // The doctor looked in and left; the patient sits waiting.
    if (isOnline(c.patientLastSeenAt, now)) return t >= since + grace ? 'doctor_unavailable' : null;
    // Nobody there any more: whoever came last found the other one gone.
    if (t >= Math.max(since, c.endsAt.getTime()) + grace)
      return c.doctorJoinedAt.getTime() > (c.patientJoinedAt?.getTime() ?? 0)
        ? 'missed'
        : 'doctor_unavailable';
  }
  if (c.status === 'scheduled') {
    if (!c.patientJoinedAt && t >= c.endsAt.getTime() + grace) return 'missed';
    const remindFrom = c.startsAt.getTime() - policy.reminderMinutesBefore * MINUTE;
    if (!c.reminderSentAt && t >= remindFrom && t < c.startsAt.getTime()) return 'remind';
  }
  return null;
}

// --- Payment ---------------------------------------------------------------------------------

/**
 * The one payment state every screen shows (patient and hospital), from the booking's payment status
 * and the consultation:
 * pending: waiting for the payment · failed: the last attempt failed (can be tried again while the
 * slot is held) · expired: never paid in time · cancelled: cancelled before it was paid
 */
export const PAYMENT_STATES = [
  'pending',
  'failed',
  'expired',
  'cancelled',
  'paid',
  'refunded',
  'waived',
] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

export function paymentStateOf(
  c: Pick<Consultation, 'status' | 'paymentFailedAt'>,
  paymentStatus: 'unpaid' | 'paid' | 'waived' | 'refunded',
): PaymentState {
  if (paymentStatus !== 'unpaid') return paymentStatus;
  if (c.status === 'cancelled') return 'cancelled';
  if (c.paymentFailedAt) return 'failed';
  return c.status === 'expired' ? 'expired' : 'pending';
}

// --- Cancelling and refunds -----------------------------------------------------------------

export type CancelledBy = 'patient' | 'staff';

export interface CancelDecision {
  allowed: boolean;
  reason?: string;
  /** Share of the fee refunded (0–100). */
  percent: number;
}

/**
 * Whether a consultation can be cancelled now and how much comes back.
 * Patients: per the policy (full refund early, part refund late, none once started).
 * Hospital staff, and any cancellation after the doctor was unavailable: a full refund
 * (staff may choose a smaller share for a reason, e.g. a partly held consultation).
 */
export function cancelDecision(
  c: Pick<Consultation, 'status' | 'startsAt'>,
  by: CancelledBy,
  now: Date,
  policy: TeleconsultPolicy,
  staffPercent = 100,
): CancelDecision {
  if (FINAL_STATUSES.includes(c.status) || c.status === 'expired')
    return {
      allowed: false,
      reason: `A ${c.status.replace('_', ' ')} consultation can't be cancelled`,
      percent: 0,
    };
  if (c.status === 'awaiting_payment') return { allowed: true, percent: 0 };
  if (by === 'staff') return { allowed: true, percent: Math.min(100, Math.max(0, staffPercent)) };
  if (c.status === 'doctor_unavailable') return { allowed: true, percent: 100 };
  if (c.status === 'waiting' || c.status === 'in_progress')
    return { allowed: false, reason: 'The consultation has already started', percent: 0 };
  // scheduled
  const msBefore = c.startsAt.getTime() - now.getTime();
  if (msBefore <= 0)
    return {
      allowed: false,
      reason: 'The consultation time has started: it can no longer be cancelled',
      percent: 0,
    };
  if (msBefore >= policy.fullRefundHoursBefore * HOUR) return { allowed: true, percent: 100 };
  return { allowed: true, percent: policy.lateCancelRefundPercent };
}

// --- Rescheduling ---------------------------------------------------------------------------

export interface RescheduleDecision {
  allowed: boolean;
  reason?: string;
  /** Whether the move counts toward the patient's limit. */
  counts: boolean;
}

/** Whether the patient (or staff) may move the consultation to another slot now. */
export function rescheduleDecision(
  c: Pick<Consultation, 'status' | 'startsAt' | 'freeReschedule' | 'refund'>,
  by: CancelledBy,
  rescheduleCount: number,
  maxReschedules: number,
  now: Date,
  policy: TeleconsultPolicy,
): RescheduleDecision {
  const refunded = (c.refund?.amount ?? 0) > 0;
  const over = (reason: string) => ({ allowed: false, reason, counts: false });
  if (c.status === 'doctor_unavailable') return { allowed: true, counts: false };
  if (c.status === 'scheduled') {
    if (by === 'staff') return { allowed: true, counts: false };
    if (c.startsAt <= now) return over('The consultation time has started');
    if (c.freeReschedule) return { allowed: true, counts: false };
    if (rescheduleCount >= maxReschedules)
      return over(`This consultation was already moved ${maxReschedules} times: please contact the hospital`);
    return { allowed: true, counts: true };
  }
  if (c.status === 'missed') {
    if (refunded) return over('This missed consultation was refunded: please book a new one');
    if (by === 'staff') return { allowed: true, counts: false };
    if (!policy.rescheduleAfterMissed)
      return over('Missed consultations cannot be moved: please book a new one');
    if (now.getTime() - c.startsAt.getTime() > MISSED_RESCHEDULE_DAYS * 24 * HOUR)
      return over(`Missed consultations can be moved within ${MISSED_RESCHEDULE_DAYS} days`);
    if (rescheduleCount >= maxReschedules)
      return over(`This consultation was already moved ${maxReschedules} times: please contact the hospital`);
    return { allowed: true, counts: true };
  }
  return over(`A ${c.status.replace('_', ' ')} consultation can't be moved`);
}
