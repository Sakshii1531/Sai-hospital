import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import {
  addHospitalDays,
  fromMinutes,
  hospitalDateTime,
  hospitalTimeOf,
  hospitalToday,
  hospitalWeekday,
  toMinutes,
} from '../../core/time/hospital-time.js';
import { doctorService, onDoctorDeactivated } from '../doctors/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { notifyStaff } from '../inbox/index.js';
import type { Intake } from '../intake/index.js';
import {
  hasBenefit,
  membershipService,
  registerMembershipUsage,
  type MembershipChoice,
} from '../memberships/index.js';
import {
  PREPAY_HOLD_MINUTES,
  paymentService,
  prepayHoldUntil,
  registerPayable,
  retryHoldUntil,
} from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import {
  CLINIC_ONLY,
  HOLD_EXPIRED_REASON,
  type Appointment,
  type AppointmentMode,
  type AppointmentStatus,
} from './appointment.model.js';
import { appointmentNotify, type ChangedBy } from './appointment.notify.js';
import { isWaiting, nextToCall, nowServing, queueStatus } from './appointment.queue.js';
import { choosePrice, findFollowUp, takePrice } from './appointment.pricing.js';
import { appointmentRepository } from './appointment.repository.js';
import type {
  AppointmentDto,
  AvailabilityDto,
  AvailabilityQuery,
  BookAppointmentInput,
  ListAppointmentsQuery,
  DoctorRatingsDto,
  DoctorRatingsQuery,
  DoctorRatingsSummaryDto,
  MissedAppointmentsDto,
  MissedAppointmentsQuery,
  MyDayDto,
  MyAppointmentsQuery,
  QueueBoardDto,
  QueueBoardQuery,
  QueueStatusDto,
  QuoteDto,
  QuoteQuery,
  RescheduleAppointmentInput,
  UpdateAppointmentStatusInput,
} from './appointment.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };

const VIDEO_MANAGED_ELSEWHERE = 'Video consultations are managed from the video consultation page';
const HOME_MANAGED_ELSEWHERE = 'Home visits are managed from the Home visits page';

/** Why the clinic's own actions (front desk, patient's clinic list) don't apply to this visit, if they don't. */
const managedElsewhere = (a: Pick<Appointment, 'mode'> | Pick<AppointmentDto, 'mode'>) =>
  a.mode === 'video' ? VIDEO_MANAGED_ELSEWHERE : a.mode === 'home_visit' ? HOME_MANAGED_ELSEWHERE : undefined;

function assertClinic(a: Pick<Appointment, 'mode'> | Pick<AppointmentDto, 'mode'>) {
  const elsewhere = managedElsewhere(a);
  if (elsewhere) throw AppError.badRequest(elsewhere);
}

/** Furthest ahead a patient can book. */
const MAX_DAYS_AHEAD = 60;

/** How long the reception still finds an expired booking (to tell the patient why). */
const EXPIRED_SHOWN_DAYS = 7;

/** How long after marking a visit done it can be undone. */
const UNDO_MINUTES = 10;

/** How many times a patient may move a visit themselves; after that, the front desk can. */
export const MAX_PATIENT_RESCHEDULES = 2;

/** A missed hospital visit that can still be used: for a new time, or a walk-in. */
const stillValid = (a: Appointment, now = new Date()) =>
  a.status === 'missed' && (a.validUntil ?? '') >= hospitalToday(now);

/**
 * Whether the patient can still move this visit themselves: booked, not started, under the
 * limit; or missed and still valid (a new time is free and doesn't count toward the limit).
 */
const patientCanReschedule = (a: Appointment, now = new Date()) =>
  (a.status === 'booked' && a.startsAt > now && (a.rescheduleCount ?? 0) < MAX_PATIENT_RESCHEDULES) ||
  stillValid(a, now);

/**
 * Which status changes the front desk may make. no_show -> booked undoes an older no-show;
 * missed -> checked_in is a walk-in within the validity days. expired is final.
 */
const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending_payment: ['cancelled'],
  booked: ['checked_in', 'cancelled', 'missed'],
  checked_in: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  missed: ['checked_in', 'cancelled'],
  expired: [],
  no_show: ['booked'],
};

/**
 * The last day a visit can still be checked in: fixed when it was missed (validUntil), otherwise
 * its date plus the hospital's validity days (Admin › Settings).
 */
const lastCheckInDay = (a: Pick<Appointment, 'date' | 'validUntil'>, validityDays: number) =>
  a.validUntil ?? addHospitalDays(a.date, validityDays);

const asIds = (ids: string[]) => ids.filter((id) => Types.ObjectId.isValid(id));

/**
 * App bookings whose online payment never came in time are released (see PREPAY_HOLD_MINUTES).
 * The grace rule, for the visits in `scope`: booked hospital visits nobody checked in for within
 * the grace minutes after their time are marked missed (their slot is let go, nobody else's time
 * changes), and missed visits whose last valid day is over expire. The worker runs it every
 * minute; reads run it for what they show, so it holds without the worker too. Conditional
 * updates, so running it twice, or next to a check-in, is safe.
 */
async function settle(scope: Record<string, unknown> = {}, now = new Date()) {
  // App bookings whose online payment never came: their slot goes back first.
  const released = await appointmentRepository.releaseExpiredVisitHolds(scope, now);
  const { validityDays, graceMinutes } = await settingsService.appointmentRules();
  const due = await appointmentRepository.dueToMiss(scope, new Date(now.getTime() - graceMinutes * 60_000));
  let missed = 0;
  for (const a of due) {
    const done = await appointmentRepository.markMissed(a._id.toString(), a.startsAt, {
      missedAt: now,
      validUntil: a.validUntil ?? addHospitalDays(a.date, validityDays),
    });
    if (done) missed++;
  }
  const expired = await appointmentRepository.expireMissed(scope, hospitalToday(now));
  return { released, missed, expired };
}

/** The reminder goes out up to a day before the visit, in the daytime only. */
const REMIND_HOURS_BEFORE = 24;
const REMIND_FROM = '08:00';
const REMIND_UNTIL = '21:00';
/** Booked (or moved) closer to its time than this, a visit gets no reminder: they just heard. */
const REMIND_MIN_LEAD_MS = 2 * 60 * 60_000;

/** Tells the patient their hospital visit is booked: once, and only once it really is. */
async function announceBooked(id: string) {
  const claimed = await appointmentRepository.claimConfirmation(id);
  if (claimed) await appointmentNotify.booked(claimed);
}

/** The worker's run: reminders for hospital visits coming up (see REMIND_HOURS_BEFORE). */
async function sendReminders(now = new Date()) {
  const time = hospitalTimeOf(now);
  if (time < REMIND_FROM || time >= REMIND_UNTIL) return 0;
  const due = await appointmentRepository.dueForReminder(
    now,
    new Date(now.getTime() + REMIND_HOURS_BEFORE * 60 * 60_000),
    REMIND_MIN_LEAD_MS,
  );
  let sent = 0;
  for (const { _id } of due) {
    const claimed = await appointmentRepository.claimReminder(_id, now);
    if (!claimed) continue;
    await appointmentNotify.reminder(claimed, now);
    sent++;
  }
  return sent;
}

const dayLabel = (date: string) => formatHospitalDate(hospitalDateTime(date, '12:00'));

/** Timing rules on top of TRANSITIONS: why a change isn't allowed yet (or any more). */
function timingProblem(a: Appointment, status: AppointmentStatus, validityDays: number, now = new Date()) {
  const today = hospitalToday(now);
  const when = `${hospitalTimeOf(a.startsAt)}, ${formatHospitalDate(a.startsAt)}`;
  const lastDay = lastCheckInDay(a, validityDays);
  if ((status === 'no_show' || status === 'missed') && a.startsAt > now)
    return `“Did not come” can only be marked after the appointment time (${when})`;
  if (status === 'checked_in' && a.date > today)
    return `Patients can be checked in on the appointment day (${formatHospitalDate(a.startsAt)})`;
  if (status === 'checked_in' && lastDay < today)
    return validityDays === 0
      ? `This booking was for ${formatHospitalDate(a.startsAt)} and could only be checked in that day: book a new appointment`
      : `This booking expired on ${dayLabel(lastDay)} (valid ${validityDays} day${validityDays === 1 ? '' : 's'} after the appointment): book a new appointment`;
  if (status === 'booked' && lastDay < today)
    return validityDays === 0
      ? '“Did not come” can only be undone on the appointment day'
      : `“Did not come” can only be undone until ${dayLabel(lastDay)}, while the booking is valid`;
  return undefined;
}

/** Taken from the id, so every booking has one, older ones too. */
const bookingNo = (a: Pick<Appointment, '_id'>) => `APT-${a._id.toString().slice(-8).toUpperCase()}`;

/** `validityDays` (Admin › Settings) adds checkInUntil to booked, missed and no-show visits. */
export function toAppointmentDto(a: Appointment, validityDays?: number): AppointmentDto {
  const patient = a.patientId as Ref;
  const startsAt = a.startsAt.toISOString();
  return {
    id: a._id.toString(),
    bookingNo: bookingNo(a),
    patient:
      'name' in patient
        ? {
            id: patient._id.toString(),
            name: patient.name,
            email: patient.email ?? '',
            ...(patient.phone && { phone: patient.phone }),
          }
        : { id: patient.toString(), name: '', email: '' },
    ...(a.forPerson && { forMember: toForMemberDto(a.forPerson) }),
    ...(a.intake && { intake: a.intake }),
    doctor: toRef(a.doctorId as Ref),
    branch: toRef(a.branchId as Ref),
    department: toRef(a.departmentId as Ref),
    mode: a.mode ?? 'in_person',
    ...(a.status === 'pending_payment' &&
      a.holdExpiresAt && { holdExpiresAt: a.holdExpiresAt.toISOString() }),
    date: a.date,
    time: hospitalTimeOf(a.startsAt),
    startsAt,
    endsAt: a.endsAt.toISOString(),
    token: a.token,
    baseFee: a.baseFee ?? a.fee,
    discount: a.discount ?? 0,
    fee: a.fee,
    freeConsultation: a.usedFreeConsultation ?? false,
    ...(a.followUpOf && a.followUpValidUntil && { followUpPrice: { validUntil: a.followUpValidUntil } }),
    priority: a.priority ?? false,
    paymentStatus: a.paymentStatus,
    status: a.status,
    ...(a.notes && { notes: a.notes }),
    ...(a.cancelReason && { cancelReason: a.cancelReason }),
    rescheduleCount: a.rescheduleCount ?? 0,
    canReschedule: patientCanReschedule(a),
    ...(a.originalStartsAt && { originalStartsAt: a.originalStartsAt.toISOString() }),
    ...(a.calledAt && { calledAt: a.calledAt.toISOString() }),
    ...(validityDays !== undefined &&
      ['booked', 'pending_payment', 'no_show'].includes(a.status) && {
        checkInUntil: lastCheckInDay(a, validityDays),
      }),
    ...(a.status === 'missed' && a.validUntil && { checkInUntil: a.validUntil }),
    ...(a.missedAt && { missedAt: a.missedAt.toISOString() }),
    ...(a.validUntil && (a.status === 'missed' || a.status === 'booked') && { validUntil: a.validUntil }),
    ...(a.missedSlotAt && { missedSlotAt: a.missedSlotAt.toISOString() }),
    ...(a.followedUpAt && { followedUpAt: a.followedUpAt.toISOString() }),
    ...(a.completedAt && { completedAt: a.completedAt.toISOString() }),
    ...(a.status === 'completed' &&
      (a.mode ?? 'in_person') === 'in_person' &&
      a.completedAt && {
        undoUntil: new Date(a.completedAt.getTime() + UNDO_MINUTES * 60_000).toISOString(),
      }),
    ...(a.hasPrescription && { hasPrescription: true }),
    ...(a.followUpDate && { followUpDate: a.followUpDate }),
    ...(a.feedback && {
      feedback: {
        rating: a.feedback.rating,
        ...(a.feedback.comment && { comment: a.feedback.comment }),
        at: a.feedback.at.toISOString(),
      },
    }),
    ...(a.combinedBookingId && { combinedBookingId: a.combinedBookingId.toString() }),
    bookedBy: a.bookedBy,
    createdAt: a.createdAt.toISOString(),
  };
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** `noticeMinutes`: slots starting sooner than this from now are not available (online consultations). */
async function computeSlots(doctorId: string, date: string, now = new Date(), noticeMinutes = 0) {
  const doctor = await doctorService.getBookable(doctorId);
  const weekday = hospitalWeekday(date);
  // Everything the doctor already has that day, start to end: a visit booked before the slot length
  // was changed can cover part of two of today's slots. Home visits count with their travel.
  const blocked = (await appointmentRepository.heldRanges(doctorId, date, now)).map((b) => blockOf(b));
  const clashes = (start: Date) => {
    const from = start.getTime();
    const to = from + doctor.slotMinutes * 60_000;
    return blocked.some(([bFrom, bTo]) => from < bTo && bFrom < to);
  };

  const earliest = now.getTime() + noticeMinutes * 60_000;

  const slots = doctor.schedule
    .filter((w) => w.day === weekday)
    .flatMap((w) => {
      const times: string[] = [];
      for (let m = toMinutes(w.start); m + doctor.slotMinutes <= toMinutes(w.end); m += doctor.slotMinutes) {
        times.push(fromMinutes(m));
      }
      return times;
    })
    .sort()
    .map((time) => {
      const startsAt = hospitalDateTime(date, time);
      return {
        time,
        startsAt: startsAt.toISOString(),
        available: startsAt > now && startsAt.getTime() >= earliest && !clashes(startsAt),
      };
    });

  return { doctor, slots };
}

/** When a held visit keeps the doctor busy, in ms: a home visit with its travel before and after. */
function blockOf(a: Pick<Appointment, 'startsAt' | 'endsAt' | 'travelMinutes'>): [number, number] {
  const travel = (a.travelMinutes ?? 0) * 60_000;
  return [a.startsAt.getTime() - travel, a.endsAt.getTime() + travel];
}

/** How a home visit is placed: its length at the home, the travel either side, and the notice needed. */
export interface HomeSlotRules {
  visitMinutes: number;
  travelMinutes: number;
  noticeMinutes: number;
}

/**
 * A doctor's home-visit times on a date: from their own home-visit hours (never the clinic's), one
 * every visit + travel, so two visits always have the travel time between them. A time is open when
 * the visit and its travel either side are clear of the clinic hours and of anything already
 * booked (any kind), and it starts after the notice.
 */
async function computeHomeSlots(
  doctorId: string,
  date: string,
  rules: HomeSlotRules,
  now = new Date(),
  /** A visit being moved: its own current time doesn't stand in its way. */
  exceptId?: string,
) {
  const doctor = await doctorService.getBookable(doctorId);
  const weekday = hospitalWeekday(date);
  const held = await appointmentRepository.heldRanges(doctorId, date, now);
  const busy = held.filter((h) => h._id.toString() !== exceptId).map((h) => blockOf(h));
  const clinic = doctor.schedule
    .filter((w) => w.day === weekday)
    .map(
      (w) => [hospitalDateTime(date, w.start).getTime(), hospitalDateTime(date, w.end).getTime()] as const,
    );
  const travel = rules.travelMinutes * 60_000;
  const length = rules.visitMinutes * 60_000;
  const earliest = now.getTime() + rules.noticeMinutes * 60_000;
  const step = rules.visitMinutes + rules.travelMinutes;
  const slots = doctor.homeVisitSchedule
    .filter((w) => w.day === weekday)
    .flatMap((w) => {
      const times: string[] = [];
      for (let m = toMinutes(w.start); m + rules.visitMinutes <= toMinutes(w.end); m += step)
        times.push(fromMinutes(m));
      return times;
    })
    .sort()
    .map((time) => {
      const startsAt = hospitalDateTime(date, time);
      const from = startsAt.getTime() - travel;
      const to = startsAt.getTime() + length + travel;
      const overlaps = ([bFrom, bTo]: readonly [number, number]) => from < bTo && bFrom < to;
      return {
        time,
        startsAt: startsAt.toISOString(),
        available: startsAt.getTime() >= earliest && !clinic.some(overlaps) && !busy.some(overlaps),
      };
    });
  return { doctor, slots };
}

/**
 * A hospital visit booked in the app waits up to this long for its online payment: a slot starting
 * sooner would leave the patient (almost) no time to pay, so the app doesn't offer it. The front
 * desk can still book it.
 */
export const APP_BOOKING_NOTICE_MINUTES = PREPAY_HOLD_MINUTES;

/** Refuses an online slot that starts too soon for the doctor to prepare and the patient to pay. */
function assertNotice(
  startsAt: Date,
  noticeMinutes: number,
  now = new Date(),
  what = 'Online consultations need',
) {
  if (noticeMinutes > 0 && startsAt.getTime() < now.getTime() + noticeMinutes * 60_000)
    throw AppError.badRequest(`${what} at least ${noticeMinutes} minutes' notice. Please pick a later time.`);
}

/** The follow-up price holds for a limited time: patients can't move the visit past it. */
function checkFollowUpWindow(a: Appointment, date: string) {
  if (a.followUpOf && a.followUpValidUntil && date > a.followUpValidUntil)
    throw AppError.badRequest(
      `The follow-up price is valid until ${dayLabel(a.followUpValidUntil)}: pick a date up to then, or contact the hospital`,
    );
}

function checkBookingWindow(date: string) {
  const ahead = daysBetween(hospitalToday(), date);
  if (ahead < 0 || ahead > MAX_DAYS_AHEAD) {
    throw AppError.badRequest(`Pick a date between today and ${MAX_DAYS_AHEAD} days ahead`);
  }
}

/**
 * What became of a video booking when its payment came in:
 * - confirmed: the held slot is now booked
 * - revived: the hold had run out but the slot was still free, so it is booked after all
 * - slot_lost: the booking was cancelled meanwhile (hold ran out and the slot went, or the
 *   patient cancelled): the money must be refunded
 */
export type VideoPaymentOutcome = 'confirmed' | 'revived' | 'slot_lost';
type VideoPaidListener = (appointmentId: string, outcome: VideoPaymentOutcome) => Promise<void>;
const videoPaidListeners: VideoPaidListener[] = [];

type VisitCompletedListener = (a: Appointment) => Promise<void>;
const visitCompletedListeners: VisitCompletedListener[] = [];

/** Told when a hospital visit is marked done. The visits module listens, so appointments never imports it. */
export function onVisitCompleted(listener: VisitCompletedListener) {
  visitCompletedListeners.push(listener);
}

/** The video consultation module listens here, so appointments never imports it (no cycle). */
export function onVideoPaid(listener: VideoPaidListener) {
  videoPaidListeners.push(listener);
}

type VideoPaymentFailedListener = (appointmentId: string) => Promise<void>;
const videoPaymentFailedListeners: VideoPaymentFailedListener[] = [];

/** Told when the gateway reports a failed attempt to pay for a video booking. */
export function onVideoPaymentFailed(listener: VideoPaymentFailedListener) {
  videoPaymentFailedListeners.push(listener);
}

const idOf = (ref: Ref) => ('name' in ref ? ref._id : ref).toString();

/**
 * Settles what a payment means for the booking as it is now, or null if the booking changed
 * under us (e.g. its hold was released at that very moment): the caller then looks again.
 */
async function applyVideoPayment(a: Appointment, now: Date): Promise<VideoPaymentOutcome | null> {
  const id = a._id.toString();
  if (a.status === 'pending_payment') {
    if (a.startsAt <= now && a.holdExpiresAt && a.holdExpiresAt <= now) {
      // So late that the consultation time has passed: release it, then refund.
      await appointmentRepository.releaseExpiredHolds({ _id: id }, now);
      return null;
    }
    const updated = await appointmentRepository.transition(id, ['pending_payment'], {
      $set: { status: 'booked', paymentStatus: 'paid' },
      $unset: { holdExpiresAt: 1 },
    });
    return updated && 'confirmed';
  }
  if (a.status === 'cancelled') {
    if (a.cancelReason === HOLD_EXPIRED_REASON && a.startsAt > now) {
      try {
        // Another patient's run-out hold must not stand in the way.
        await appointmentRepository.releaseExpiredHolds(
          { doctorId: idOf(a.doctorId as Ref), startsAt: a.startsAt },
          now,
        );
        const revived = await appointmentRepository.transition(id, ['cancelled'], {
          $set: { status: 'booked', paymentStatus: 'paid', holdsSlot: true },
          $unset: { holdExpiresAt: 1, cancelReason: 1 },
        });
        return revived && 'revived';
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err; // someone else has the slot now
      }
    }
    const lost = await appointmentRepository.transition(id, ['cancelled'], {
      $set: { paymentStatus: 'paid' },
    });
    return lost && 'slot_lost';
  }
  await appointmentRepository.markPaid(id);
  return 'confirmed';
}

/**
 * The payment for a booking that waited for it: a video consultation, or a hospital visit booked
 * in the app. Idempotent: verify and the webhook may both call it, and webhooks can be repeated. A
 * repeat tells the video listeners again (they ignore what they already did), so a run that was
 * cut short is finished. A hospital visit whose slot was lost meanwhile is cancelled and paid: the
 * payments module gives that money back (it is worth nothing now).
 */
async function confirmHeldPayment(id: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const a = await appointmentRepository.findById(id);
    if (!a) return;
    let outcome: VideoPaymentOutcome | null;
    if (a.paymentStatus === 'unpaid') outcome = await applyVideoPayment(a, new Date());
    else if (a.paymentStatus === 'paid') outcome = a.status === 'cancelled' ? 'slot_lost' : 'confirmed';
    else return; // free, or already refunded
    if (!outcome) continue;
    if (a.mode === 'video') for (const listener of videoPaidListeners) await listener(id, outcome);
    // A hospital visit (not with lab tests still being booked: that announces itself).
    else if (outcome !== 'slot_lost' && a.mode !== 'home_visit') await announceBooked(id);
    return;
  }
  // The gateway sends the webhook again when it gets an error.
  throw AppError.conflict('The booking is changing, please try again');
}

/** Booked together with lab tests: under that booking, with the id it reserved. */
type Grouped = { _id: Types.ObjectId; combinedBookingId: Types.ObjectId };

/**
 * Books a hospital visit at the given time: price, membership benefits and token are worked out here.
 * `prepay` (patient app bookings): with something to pay it waits for the online payment
 * (pending_payment, holding the slot until holdExpiresAt) and is booked once paid; nothing to pay,
 * it is booked at once. Staff bookings are booked at once and can be paid at the counter.
 */
async function createVisit({
  patientId,
  familyMemberId,
  doctor,
  date,
  startsAt,
  holdsSlot = true,
  notes,
  intake,
  membershipChoice,
  bookedBy,
  grouped,
  prepay = false,
  announce = true,
}: {
  patientId: string;
  familyMemberId?: string;
  doctor: Awaited<ReturnType<typeof doctorService.getBookable>>;
  date: string;
  startsAt: Date;
  holdsSlot?: boolean;
  notes?: string;
  intake?: Intake;
  membershipChoice?: MembershipChoice;
  bookedBy: 'patient' | 'admin';
  grouped?: Grouped;
  prepay?: boolean;
  /** Tell the patient once it is booked (not walk-ins at the desk, nor visits booked with lab tests: the bookings module does once all is booked). */
  announce?: boolean;
}) {
  const forPerson = familyMemberId ? await familyService.forPerson(patientId, familyMemberId) : undefined;
  const membership = await membershipService.forBooking(patientId, {
    forFamily: Boolean(forPerson),
    choice: membershipChoice,
  });
  const followUp = await findFollowUp({ patientId, doctorId: doctor.id, familyMemberId });
  if (prepay && doctor.consultationFee > 0) paymentService.assertOnlinePayments();
  const price = await takePrice(doctor.consultationFee, date, { membership, followUp });
  const waitForPayment = prepay && price.fee > 0;
  const created = await appointmentRepository
    .create({
      ...grouped,
      patientId: patientId as unknown as Types.ObjectId,
      ...(forPerson && { forPerson }),
      ...(intake && { intake }),
      doctorId: doctor.id as unknown as Types.ObjectId,
      branchId: doctor.branch.id as unknown as Types.ObjectId,
      departmentId: doctor.department.id as unknown as Types.ObjectId,
      date,
      startsAt,
      endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
      token: await appointmentRepository.nextToken(doctor.id, date),
      ...price,
      priority: hasBenefit(membership?.benefits, 'priority_appointments'),
      paymentStatus: price.fee === 0 ? 'waived' : 'unpaid',
      ...(waitForPayment && {
        status: 'pending_payment',
        holdExpiresAt: prepayHoldUntil(new Date(), startsAt),
      }),
      holdsSlot,
      ...(notes && { notes }),
      bookedBy,
    })
    .catch(async (err: unknown) => {
      // Lost the slot to a concurrent booking: give the free consultation back.
      if (price.usedFreeConsultation) await membershipService.releaseFreeConsultation(price.membershipId!);
      throw err;
    });
  // Waiting for its online payment, it is announced when the payment comes in.
  if (announce && created.status === 'booked') await announceBooked(created._id.toString());
  return toAppointmentDto(created, await settingsService.appointmentValidityDays());
}

// A doctor who stops: nobody can book them any more, but those already booked would come for nothing.
// Staff decide what each patient wants (another doctor, or a refund), so they are told at once.
onDoctorDeactivated(async (doctor) => {
  const upcoming = await appointmentRepository.countUpcoming(doctor.id);
  if (!upcoming) return;
  await notifyStaff({
    permissions: ['appointments.view'],
    branchId: doctor.branch.id,
    event: 'staff.doctor_deactivated',
    title: `${doctor.name} still has ${upcoming} ${upcoming === 1 ? 'booking' : 'bookings'}`,
    body: `${doctor.name} was switched off and can no longer be booked, but ${upcoming === 1 ? 'one booking is' : `${upcoming} bookings are`} still to come. Call the patients, then move or cancel each one (cancelling refunds what was paid).`,
    link: `/admin/appointments?doctorId=${doctor.id}`,
    refId: doctor.id,
  });
});

registerMembershipUsage('appointments', async (membershipId) => ({
  label: 'Doctor consultations (hospital, video, home)',
  ...(await appointmentRepository.membershipUsage(membershipId)),
}));

registerPayable('appointment', {
  async describe(id) {
    const a = await appointmentRepository.findById(id);
    if (!a) return null;
    const dto = toAppointmentDto(a);
    const video = a.mode === 'video';
    if (a.mode === 'home_visit')
      // One payment for the consultation and the home-visit fee, taken by the home-visits module.
      return {
        patientId: dto.patient.id,
        branchId: dto.branch.id,
        amount: a.fee,
        description: `Home visit · ${dto.doctor.name}`,
        settled: a.paymentStatus === 'paid',
        onlineOnly: true,
        notPayableReason:
          'A home visit is paid together with its home-visit fee: pay it from the Home visits page',
      };
    const pending = a.status === 'pending_payment';
    const holdOver = pending && (!a.holdExpiresAt || a.holdExpiresAt <= new Date());
    const released = holdOver || (a.cancelReason === HOLD_EXPIRED_REASON && a.status === 'cancelled');
    const reason =
      a.paymentStatus !== 'unpaid'
        ? `This appointment is ${a.paymentStatus === 'paid' ? 'already paid' : 'not payable'}`
        : released
          ? 'The time you picked was released because the payment was not completed in time. Please book again.'
          : a.status === 'cancelled' || a.status === 'no_show'
            ? 'This appointment was cancelled'
            : a.status === 'expired'
              ? 'This booking has expired'
              : undefined;
    return {
      patientId: dto.patient.id,
      branchId: dto.branch.id,
      ...(a.forPerson && { memberId: a.forPerson.memberId.toString() }),
      amount: a.fee,
      // Video consultations have their own refunds (teleconsult module).
      ...(!video && { worth: a.status === 'cancelled' ? 0 : a.fee }),
      description: `${video ? 'Video consultation' : 'Consultation'} · ${dto.doctor.name} · ${formatHospitalDate(a.startsAt)}${a.forPerson ? ` · for ${a.forPerson.name}` : ''}`,
      settled: a.paymentStatus === 'paid' || (!video && a.paymentStatus === 'refunded'),
      // Video consultations, and app bookings waiting for their payment, are confirmed online only.
      ...((video || pending) && { onlineOnly: true }),
      ...(pending && !holdOver && a.holdExpiresAt && { holdUntil: a.holdExpiresAt }),
      ...(video && { video: true }),
      ...(a.status === 'cancelled' && { cancelled: true }),
      ...(released && a.paymentStatus === 'unpaid' && { released: true }),
      ...(reason && { notPayableReason: reason }),
    };
  },
  shortenHold: (id, until) => appointmentRepository.shortenHold(id, until),
  async markPaid(id) {
    const a = await appointmentRepository.findById(id);
    const waited =
      a?.mode === 'video' ||
      a?.status === 'pending_payment' ||
      (a?.status === 'cancelled' && a.cancelReason === HOLD_EXPIRED_REASON);
    if (waited) return confirmHeldPayment(id);
    await appointmentRepository.markPaid(id);
  },
  markRefunded: (id) => appointmentRepository.markRefunded(id),
  async markFailed(id) {
    await appointmentRepository.shortenHold(id, retryHoldUntil());
    const a = await appointmentRepository.findById(id);
    if (a?.mode === 'video' && a.paymentStatus === 'unpaid')
      for (const listener of videoPaymentFailedListeners) await listener(id);
  },
  async invoice(id) {
    const a = await appointmentRepository.findById(id);
    if (!a) return null;
    const dto = toAppointmentDto(a);
    return {
      billTo: {
        name: a.forPerson?.name ?? dto.patient.name,
        ...(dto.patient.phone && { phone: dto.patient.phone }),
      },
      facts: [
        ['Booking ID', dto.bookingNo],
        [
          a.mode === 'video' ? 'Video consultation' : 'Visit',
          `${formatHospitalDate(a.startsAt)}, ${hospitalTimeOf(a.startsAt)}${a.mode === 'video' ? '' : ` · token ${a.token}`}`,
        ],
      ],
      items: [
        {
          description: `${a.mode === 'video' ? 'Video consultation' : 'Consultation'} · ${dto.doctor.name}`,
          detail: dto.department.name,
          amount: a.baseFee,
        },
      ],
      adjustments: a.discount
        ? [
            {
              label: a.followUpOf
                ? 'Follow-up discount'
                : a.usedFreeConsultation
                  ? 'Free consultation (membership)'
                  : 'Membership discount',
              amount: -a.discount,
            },
          ]
        : [],
    };
  },
});

export const appointmentService = {
  async availability({ doctorId, date, noticeMinutes }: AvailabilityQuery): Promise<AvailabilityDto> {
    checkBookingWindow(date);
    const { doctor, slots } = await computeSlots(doctorId, date, new Date(), noticeMinutes);
    return { doctorId, date, slotMinutes: doctor.slotMinutes, fee: doctor.consultationFee, slots };
  },

  /** What a booking would cost, before it is made (the same rules as booking). */
  async quote(
    { doctorId, date, patientId, familyMemberId, membership: choice }: QuoteQuery,
    actor: AuthUser,
  ): Promise<QuoteDto> {
    const forId = actor.role === 'admin' ? patientId : actor.id;
    if (!forId) throw AppError.badRequest('Choose the patient');
    const doctor = await doctorService.getBookable(doctorId);
    const [membership, followUp] = await Promise.all([
      membershipService.forBooking(forId, { forFamily: Boolean(familyMemberId), choice }),
      findFollowUp({ patientId: forId, doctorId, familyMemberId }),
    ]);
    const applies = followUp && date <= followUp.validUntil ? followUp : null;
    const { reason, baseFee, discount, fee } = choosePrice(doctor.consultationFee, {
      membership,
      followUp: applies,
    });
    return {
      reason,
      baseFee,
      discount,
      fee,
      ...(followUp &&
        followUp.rule.charge !== 'full' &&
        baseFee > 0 && {
          followUp: {
            visitDate: followUp.visitDate,
            validUntil: followUp.validUntil,
            charge: followUp.rule.charge,
            discountPercent: followUp.rule.charge === 'free' ? 100 : followUp.rule.discountPercent,
          },
        }),
    };
  },

  async book(input: BookAppointmentInput, actor: AuthUser, grouped?: Grouped) {
    const isAdmin = actor.role === 'admin';
    if (isAdmin && !input.patientId)
      throw AppError.badRequest('patientId is required when booking for a patient');
    const patientId = isAdmin ? input.patientId! : actor.id;
    if (isAdmin) {
      const patient = await userService.getById(patientId);
      if (patient.role !== 'patient' || !patient.isActive)
        throw AppError.badRequest('Not an active patient account');
    }

    const { doctor, slots } = await computeSlots(input.doctorId, input.date);
    const slot = slots.find((s) => s.time === input.time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    // Booked in the app: time to pay before the visit (see APP_BOOKING_NOTICE_MINUTES).
    if (!isAdmin)
      assertNotice(
        new Date(slot.startsAt),
        APP_BOOKING_NOTICE_MINUTES,
        undefined,
        'Bookings in the app need',
      );
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');

    const startsAt = new Date(slot.startsAt);
    // A video booking's run-out payment hold no longer counts: release it so the unique index lets us in.
    await appointmentRepository.releaseExpiredHolds({ doctorId: input.doctorId, startsAt });
    return createVisit({
      patientId,
      familyMemberId: input.familyMemberId,
      doctor,
      date: input.date,
      startsAt,
      notes: input.notes,
      intake: input.intake,
      membershipChoice: input.membership,
      bookedBy: isAdmin ? 'admin' : 'patient',
      grouped,
      // Booked in the app: confirmed by the online payment (or at once when there is nothing to pay).
      prepay: !isAdmin,
      announce: !grouped,
    });
  },

  join: (id: string, bookingId: Types.ObjectId, anyMode = false) =>
    appointmentRepository.join(id, bookingId, anyMode),
  leave: (id: string, bookingId: Types.ObjectId) => appointmentRepository.leave(id, bookingId),

  /**
   * Front desk: someone who came without a booking, for today. At a free time, or without one (the
   * day is full) at the end of the queue, after everybody who booked.
   */
  async bookWalkIn({
    patientId,
    familyMemberId,
    doctorId,
    time,
  }: {
    patientId: string;
    familyMemberId?: string;
    doctorId: string;
    time?: string;
  }) {
    const now = new Date();
    const date = hospitalToday(now);
    if (await appointmentRepository.openOn(date, { patientId, doctorId, familyMemberId }))
      throw AppError.conflict(
        'This patient already has a visit with this doctor today: find it in the list and check them in',
      );
    if (time) {
      const { doctor, slots } = await computeSlots(doctorId, date, now);
      const slot = slots.find((s) => s.time === time);
      if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
      if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');
      const startsAt = new Date(slot.startsAt);
      await appointmentRepository.releaseExpiredHolds({ doctorId, startsAt });
      return createVisit({
        patientId,
        familyMemberId,
        doctor,
        date,
        startsAt,
        bookedBy: 'admin',
        announce: false,
      });
    }
    const doctor = await doctorService.getBookable(doctorId);
    if (!doctor.schedule.some((w) => w.day === hospitalWeekday(date)))
      throw AppError.badRequest('The doctor does not consult today');
    const open = (await appointmentRepository.dayQueue(doctorId, date)).filter(
      (a) => a.status === 'booked' || a.status === 'checked_in',
    );
    const end = Math.max(now.getTime(), ...open.map((a) => a.endsAt.getTime()));
    const startsAt = new Date(Math.min(end, hospitalDateTime(date, '23:59').getTime()));
    return createVisit({
      patientId,
      familyMemberId,
      doctor,
      date,
      startsAt,
      holdsSlot: false,
      bookedBy: 'admin',
      announce: false,
    });
  },

  /**
   * Front desk: one branch's hospital visits today, with earlier ones that can still be checked in
   * and later ones booked together with lab tests.
   */
  async deskDay(branchId: string) {
    await settle({ branchId });
    const today = hospitalToday();
    const validityDays = await settingsService.appointmentValidityDays();
    const [visits, later] = await Promise.all([
      appointmentRepository.deskDay(
        branchId,
        today,
        addHospitalDays(today, -validityDays),
        addHospitalDays(today, -EXPIRED_SHOWN_DAYS),
      ),
      appointmentRepository.combinedAfter(branchId, today),
    ]);
    return [...visits, ...later];
  },

  /** Front desk: checked in by mistake. Not once they were called in, or moved here from a missed day. */
  async undoCheckIn(id: string) {
    const updated = await appointmentRepository.undoCheckIn(id);
    if (!updated)
      throw AppError.badRequest(
        'A check-in can only be undone before the patient is called in to the doctor',
      );
    return toAppointmentDto(updated, await settingsService.appointmentValidityDays());
  },

  /**
   * Who may run a visit (call in, check in, mark done): whoever manages appointments, and the
   * visit's own doctor. Cancelling touches payments, so it stays with the former.
   */
  async assertCanRun(id: string, actor: AuthUser, status?: AppointmentStatus) {
    if (hasPermissions(actor, ['appointments.manage'])) return;
    await this.assertOwnDoctor(await this.getRecord(id), actor);
    if (status === 'cancelled') throw AppError.forbidden('Ask the hospital staff to cancel an appointment');
  },

  /** For the visit's doctor: the same person's earlier completed visits, video ones too, newest first. */
  earlierVisits(a: Appointment) {
    return appointmentRepository.completedBefore(a.startsAt, {
      patientId: toAppointmentDto(a).patient.id,
      familyMemberId: a.forPerson?.memberId.toString(),
      exceptId: a._id.toString(),
    });
  },

  async listMine(patientId: string, { page, limit, scope, standalone }: MyAppointmentsQuery) {
    const now = new Date();
    await settle({ patientId }, now);
    const validityDays = await settingsService.appointmentValidityDays();
    const today = hospitalToday(now);
    // Open visits stay upcoming after their slot time while they can still be checked in: on
    // the day (the patient follows the live queue), and missed ones until their last valid day
    // (they can pick a new time or walk in), until they are completed or closed.
    const firstOpenDay = addHospitalDays(today, -validityDays);
    const closed = { status: { $in: ['cancelled', 'no_show', 'expired'] } };
    // Never attended, and too late to: nobody marked it, but for the patient it is a missed visit.
    const lapsed = { status: { $in: ['booked', 'checked_in'] }, date: { $lt: firstOpenDay } };
    const byScope: Record<MyAppointmentsQuery['scope'], Record<string, unknown>> = {
      upcoming: {
        $or: [
          {
            status: { $in: ['booked', 'checked_in'] },
            $or: [{ startsAt: { $gte: now } }, { date: { $gte: firstOpenDay } }],
          },
          { status: 'missed', validUntil: { $gte: today } },
          { status: 'pending_payment', holdExpiresAt: { $gt: now } },
        ],
      },
      completed: { status: 'completed' },
      cancelled: { $or: [closed, lapsed] },
      past: { $or: [{ status: 'completed' }, closed, lapsed] },
    };
    // Video consultations have their own list. Home visits too while under way (code, doctor on
    // the way, missed, cancelled); once done they sit with the completed visits and prescriptions.
    const withDoneHomeVisits = scope === 'completed' || scope === 'past';
    const filter = {
      patientId,
      ...(standalone && { combinedBookingId: { $exists: false } }),
      $and: [
        withDoneHomeVisits
          ? { $or: [{ mode: CLINIC_ONLY }, { mode: 'home_visit', status: 'completed' }] }
          : { mode: CLINIC_ONLY },
        byScope[scope],
      ],
    };
    // Upcoming: the latest booked first, so a booking just made is at the top. The others: the
    // latest visit first.
    const { items, total } = await appointmentRepository.list(
      filter,
      { page, limit },
      scope === 'upcoming' ? { createdAt: -1 } : { startsAt: -1 },
    );
    return {
      items: items.map((a) => toAppointmentDto(a, validityDays)),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async list({ page, limit, mode, ...rest }: ListAppointmentsQuery) {
    // Visits booked before video consultations existed have no mode: they are hospital visits.
    const filter = { ...rest, mode: mode === 'in_person' ? CLINIC_ONLY : mode };
    await settle();
    const [{ items, total }, validityDays] = await Promise.all([
      // The latest booked first: a booking just made (or made again) is at the top.
      appointmentRepository.list(filter, { page, limit }, { createdAt: -1 }),
      settingsService.appointmentValidityDays(),
    ]);
    return {
      items: items.map((a) => toAppointmentDto(a, validityDays)),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async getById(id: string, actor: AuthUser) {
    await settle({ _id: { $in: asIds([id]) } });
    const appointment = await appointmentRepository.findById(id);
    const patient = appointment?.patientId as Ref | undefined;
    const ownerId = patient && ('name' in patient ? patient._id.toString() : patient.toString());
    if (!appointment || (actor.role !== 'admin' && ownerId !== actor.id)) {
      throw AppError.notFound('Appointment not found');
    }
    // A doctor who may not see every appointment sees their own.
    if (actor.role === 'admin' && !hasPermissions(actor, ['appointments.view']))
      await this.assertOwnDoctor(appointment, actor);
    return toAppointmentDto(appointment, await settingsService.appointmentValidityDays());
  },

  /** 404 unless the account is linked to the visit's doctor. */
  async assertOwnDoctor(a: Appointment, actor: AuthUser) {
    if ((await doctorService.findByUserId(actor.id))?.id !== toAppointmentDto(a).doctor.id)
      throw AppError.notFound('Appointment not found');
  },

  /** Patients cancel their own future bookings. */
  async cancelOwn(id: string, actor: AuthUser, reason?: string) {
    const appointment = await this.getById(id, actor);
    assertClinic(appointment);
    if (appointment.status === 'missed')
      throw AppError.badRequest(
        'This appointment was missed: pick a new time while the booking is valid, or contact the hospital',
      );
    // Not paid yet: cancelling just lets the held slot go.
    if (appointment.status === 'pending_payment')
      return this.applyStatus(id, 'cancelled', reason, ['pending_payment']);
    if (appointment.status !== 'booked')
      throw AppError.badRequest('Only booked appointments can be cancelled');
    if (new Date(appointment.startsAt) <= new Date())
      throw AppError.badRequest('This appointment has already started');
    // Booked with lab tests, the fee goes back by itself (see applyStatus).
    if (appointment.paymentStatus === 'paid' && !appointment.combinedBookingId) {
      throw AppError.badRequest(
        'This appointment is paid: reschedule it instead, or contact the hospital to cancel',
      );
    }
    return this.applyStatus(id, 'cancelled', reason, ['booked'], 'patient');
  },

  /**
   * Moves a booked visit to another slot with the same doctor. Fee, payment and membership
   * benefits stay as booked. Patients: their own visits, before they start, up to
   * MAX_PATIENT_RESCHEDULES times. Admins (front desk): any booked visit, any number of times.
   *
   * A missed visit that is still valid gets a new slot the same way, at no charge and without
   * counting toward the limit, on a day up to its validUntil (staff may go past it, which then
   * no longer applies). Nothing is held for it meanwhile: it takes whatever is still free.
   */
  async reschedule(id: string, { date, time }: RescheduleAppointmentInput, actor: AuthUser) {
    const isAdmin = actor.role === 'admin';
    const current = await this.getById(id, actor); // 404 unless it's the patient's own (or an admin)
    const appointment = (await appointmentRepository.findById(id))!;
    const doctorId = current.doctor.id;
    const missed = appointment.status === 'missed';
    const lastDay = appointment.validUntil;
    assertClinic(appointment);
    if (appointment.status === 'expired')
      throw AppError.badRequest(
        `This booking expired on ${dayLabel(lastDay ?? appointment.date)}: please book a new appointment`,
      );
    if (appointment.status === 'pending_payment')
      throw AppError.badRequest(
        'Pay for this booking first to confirm it, or cancel it and book another time',
      );
    if (appointment.status !== 'booked' && !missed)
      throw AppError.badRequest('Only booked appointments can be rescheduled');
    if (!isAdmin) {
      if (!missed && appointment.startsAt <= new Date())
        throw AppError.badRequest('This appointment has already started');
      if (!missed && (appointment.rescheduleCount ?? 0) >= MAX_PATIENT_RESCHEDULES) {
        throw AppError.badRequest(
          `This visit was already moved ${MAX_PATIENT_RESCHEDULES} times: please contact the hospital to change it`,
        );
      }
      if (lastDay && date > lastDay)
        throw AppError.badRequest(
          `Your booking is valid until ${dayLabel(lastDay)}: pick a date up to then, or contact the hospital`,
        );
      checkFollowUpWindow(appointment, date);
    }
    checkBookingWindow(date);

    const { doctor, slots } = await computeSlots(doctorId, date);
    const slot = slots.find((s) => s.time === time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    const startsAt = new Date(slot.startsAt);
    if (startsAt.getTime() === appointment.startsAt.getTime())
      throw AppError.badRequest('Pick a different time from the current one');
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');
    await appointmentRepository.releaseExpiredHolds({ doctorId, startsAt });

    const to = {
      date,
      startsAt,
      endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
      token:
        date === appointment.date ? appointment.token : await appointmentRepository.nextToken(doctorId, date),
      ...(!appointment.originalStartsAt && { originalStartsAt: appointment.startsAt }),
    };
    // Staff moving it past its last valid day decide afresh: that limit no longer applies.
    const options = { clearValidity: Boolean(isAdmin && lastDay && date > lastDay) };
    let updated: Appointment | null;
    try {
      updated = missed
        ? await appointmentRepository.rebookMissed(id, appointment.startsAt, to, options)
        : await appointmentRepository.moveSlot(id, appointment.startsAt, to, options);
    } catch (err) {
      if (isDuplicateKeyError(err))
        throw AppError.conflict('This slot is no longer available, please pick another');
      throw err;
    }
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    await appointmentRepository.resetReminder(id, startsAt, REMIND_MIN_LEAD_MS);
    await appointmentNotify.rescheduled(updated, isAdmin ? 'hospital' : 'patient', appointment.startsAt);
    return toAppointmentDto(updated, await settingsService.appointmentValidityDays());
  },

  /** Front desk / admin moves an appointment through its lifecycle. */
  async updateStatus(id: string, { status: wanted, reason }: UpdateAppointmentStatusInput) {
    await settle({ _id: { $in: asIds([id]) } });
    const appointment = await appointmentRepository.findById(id);
    if (!appointment) throw AppError.notFound('Appointment not found');
    // A home visit is marked done here too (by its doctor, with the prescription): the rest of its
    // way is the home-visits module's.
    if (!(appointment.mode === 'home_visit' && wanted === 'completed')) assertClinic(appointment);
    // "Did not come" for a hospital visit is a missed visit: the booking stays usable for the
    // validity days. (no_show is its older name; video consultations keep it.)
    const status = wanted === 'no_show' && appointment.status === 'booked' ? 'missed' : wanted;
    if (appointment.status === 'expired')
      throw AppError.badRequest(
        `This booking expired on ${dayLabel(appointment.validUntil ?? appointment.date)} without a check-in: book a new appointment`,
      );
    if (!TRANSITIONS[appointment.status].includes(status)) {
      throw AppError.badRequest(
        `Cannot change a ${appointment.status.replace('_', ' ')} appointment to ${status.replace('_', ' ')}`,
      );
    }
    const validityDays = await settingsService.appointmentValidityDays();
    const problem = timingProblem(appointment, status, validityDays);
    if (problem) throw AppError.badRequest(problem);
    if (status === 'checked_in' && (appointment.status === 'missed' || appointment.date < hospitalToday()))
      return this.checkInLate(appointment);
    if (status === 'missed') return this.markMissed(appointment);
    const updated = await this.applyStatus(id, status, reason);
    if (status === 'completed') {
      const done = await this.getRecord(id);
      for (const listener of visitCompletedListeners) await listener(done);
    }
    return updated;
  },

  /** The front desk: the patient did not come. Same as the grace rule, only sooner. */
  async markMissed(a: Appointment, now = new Date()) {
    const validityDays = await settingsService.appointmentValidityDays();
    const updated = await appointmentRepository.markMissed(a._id.toString(), a.startsAt, {
      missedAt: now,
      validUntil: a.validUntil ?? addHospitalDays(a.date, validityDays),
    });
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated, validityDays);
  },

  /**
   * The patient missed their slot but came within the validity period: check them in and move
   * the visit into today's live queue, by arrival time (like a walk-in), with a new token for
   * today. Fee, payment and membership benefits stay as booked; the missed slot is kept on the
   * visit. Nobody else's time changes.
   */
  async checkInLate(appointment: Appointment) {
    const doctorId = toAppointmentDto(appointment).doctor.id;
    const now = new Date();
    const today = hospitalToday(now);
    const doctor = await doctorService.getById(doctorId);
    const updated = await appointmentRepository.checkInLate(
      appointment._id.toString(),
      appointment.startsAt,
      {
        date: today,
        startsAt: now,
        endsAt: new Date(now.getTime() + doctor.slotMinutes * 60_000),
        token: await appointmentRepository.nextToken(doctorId, today),
      },
    );
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated);
  },

  /**
   * Front desk: patients to call. Missed visits that can still be used (within the validity
   * days), not yet called about.
   */
  async missed({ branchId }: MissedAppointmentsQuery): Promise<MissedAppointmentsDto> {
    const now = new Date();
    await settle(branchId ? { branchId } : {}, now);
    const validityDays = await settingsService.appointmentValidityDays();
    const items = await appointmentRepository.missed({ today: hospitalToday(now), branchId });
    return { items: items.map((a) => toAppointmentDto(a, validityDays)), total: items.length, validityDays };
  },

  /** Every rated doctor's average stars and count (the admin Doctors list). */
  async ratingsSummary(): Promise<DoctorRatingsSummaryDto> {
    const rows = await appointmentRepository.ratingSummary();
    return {
      doctors: rows.map((r) => ({
        doctorId: r._id.toString(),
        average: Math.round(r.average * 10) / 10,
        count: r.count,
      })),
    };
  },

  /** One doctor's average and newest ratings, with the patient's comments. */
  async ratingsOf(doctorId: string, { limit }: DoctorRatingsQuery): Promise<DoctorRatingsDto> {
    const [summary, items] = await Promise.all([
      appointmentRepository.ratingSummary(),
      appointmentRepository.ratingsOf(doctorId, limit),
    ]);
    const mine = summary.find((r) => r._id.toString() === doctorId);
    return {
      average: mine ? Math.round(mine.average * 10) / 10 : 0,
      count: mine?.count ?? 0,
      items: items.map((a) => toAppointmentDto(a)),
    };
  },

  /** Undoes "done", pressed by mistake: the patient is back with the doctor. Only for some minutes. */
  async reopen(id: string) {
    const updated = await appointmentRepository.reopen(id, new Date(Date.now() - UNDO_MINUTES * 60_000));
    if (!updated)
      throw AppError.badRequest(
        `A visit can only be reopened within ${UNDO_MINUTES} minutes of marking it done`,
      );
    return toAppointmentDto(updated);
  },

  // For the visits module, which keeps what the doctor wrote.
  setPrescribed: (id: string, followUpDate?: string) => appointmentRepository.setPrescribed(id, followUpDate),
  setFeedback: (id: string, { rating, comment }: { rating: number; comment?: string }) =>
    appointmentRepository.setFeedback(id, { rating, ...(comment && { comment }), at: new Date() }),
  /** The patient's review of a completed visit, as its rating (reviews module keeps them in step). */
  writeFeedback: (id: string, { rating, comment }: { rating: number; comment?: string }) =>
    appointmentRepository.writeFeedback(id, { rating, ...(comment && { comment }), at: new Date() }),
  setCompletionNotified: (id: string) => appointmentRepository.setCompletionNotified(id),

  /** Front desk: the patient was called about their missed visit (takes it off the call list). */
  async followUp(id: string) {
    const appointment = await appointmentRepository.findById(id);
    if (!appointment) throw AppError.notFound('Appointment not found');
    assertClinic(appointment);
    if (appointment.status !== 'booked' && appointment.status !== 'missed')
      throw AppError.badRequest('Only missed appointments need a call back');
    const updated = await appointmentRepository.markFollowedUp(id);
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated, await settingsService.appointmentValidityDays());
  },

  /**
   * Only from the status it has now (or one of `from`): two people acting at once can't undo each
   * other. Cancelling gives a membership's free consultation back, and what was paid for the visit.
   */
  /** `by`: who cancelled, for the patient's message (`none`: no message). */
  async applyStatus(
    id: string,
    status: AppointmentStatus,
    reason?: string,
    from?: AppointmentStatus[],
    by: ChangedBy = 'hospital',
  ) {
    const before = await this.getRecord(id);
    const updated = await appointmentRepository.transition(id, from ?? [before.status], {
      $set: {
        status,
        ...(status === 'completed' && { completedAt: new Date() }),
        ...(status === 'cancelled' && {
          holdsSlot: false,
          ...(reason && { cancelReason: reason }),
          ...(before.usedFreeConsultation && { usedFreeConsultation: false }),
        }),
      },
    });
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    if (status === 'cancelled') {
      if (before.usedFreeConsultation && before.membershipId)
        await membershipService.releaseFreeConsultation(before.membershipId);
      // Unpaid too: a payment may just have come in. Video consultations and home visits give no
      // `worth`: their own modules refund those.
      await paymentService.refundExcess('appointment', id, {
        label: `Consultation · ${toAppointmentDto(updated).doctor.name}`,
        ...(reason && { reason }),
      });
      // Hospital visits the patient was told about (never a payment hold that just ran out, nor a
      // visit booked with lab tests that never went through).
      const told =
        before.status !== 'pending_payment' &&
        (before.mode ?? 'in_person') === 'in_person' &&
        (!before.combinedBookingId || before.confirmationSentAt);
      if (by !== 'none' && told) await appointmentNotify.cancelled(await this.getRecord(id), by, reason);
    }
    return toAppointmentDto(await this.getRecord(id), await settingsService.appointmentValidityDays());
  },

  /** Patient (own) or admin: where a visit stands in the doctor's queue right now. */
  async queueStatus(id: string, actor: AuthUser): Promise<QueueStatusDto> {
    const dto = await this.getById(id, actor); // 404 unless it's the patient's own (or an admin)
    const me = (await appointmentRepository.findById(id))!;
    const now = new Date();
    const today = hospitalToday(now);
    const isLive = me.date === today && (me.status === 'booked' || me.status === 'checked_in');
    const [day, doctor, { graceMinutes }] = await Promise.all([
      isLive ? appointmentRepository.dayQueue(dto.doctor.id, today) : [],
      isLive ? doctorService.getById(dto.doctor.id) : { slotMinutes: 0 },
      settingsService.appointmentRules(),
    ]);
    return queueStatus(me, day, { slotMinutes: doctor.slotMinutes, graceMinutes, now, today });
  },

  /** Admin (front desk): one doctor's queue for a day, with who's in and who's next. */
  async queueBoard({ doctorId, date = hospitalToday() }: QueueBoardQuery): Promise<QueueBoardDto> {
    const now = new Date();
    await settle({ doctorId }, now);
    const [doctor, day, validityDays] = await Promise.all([
      doctorService.getById(doctorId),
      appointmentRepository.dayQueue(doctorId, date),
      settingsService.appointmentValidityDays(),
    ]);
    const count = (test: (a: Appointment) => boolean) => day.filter(test).length;
    return {
      doctor: { id: doctor.id, name: doctor.name },
      date,
      slotMinutes: doctor.slotMinutes,
      nowServingId: nowServing(day)?._id.toString() ?? null,
      nextId: nextToCall(day)?._id.toString() ?? null,
      summary: {
        waiting: count((a) => isWaiting(a, now)),
        arrived: count((a) => a.status === 'checked_in' && !a.calledAt),
        completed: count((a) => a.status === 'completed'),
        noShow: count((a) => a.status === 'no_show' || a.status === 'missed' || a.status === 'expired'),
      },
      entries: day.map((a) => toAppointmentDto(a, validityDays)),
    };
  },

  /**
   * A doctor's own day: the queue of the doctor the signed-in account is linked to
   * (Doctors › Edit › "Admin panel account"). `board` is null for every other account.
   */
  /**
   * A doctor's day: the account's own doctor's, or with `doctorId` any doctor's, for accounts that
   * may see every appointment (a doctor without that permission sees only their own).
   */
  async myDay(actor: AuthUser, date?: string, doctorId?: string): Promise<MyDayDto> {
    const own = await doctorService.findByUserId(actor.id);
    if (doctorId && doctorId !== own?.id && !hasPermissions(actor, ['appointments.view'])) {
      throw AppError.forbidden('You can only see your own patients');
    }
    const doctor = doctorId && doctorId !== own?.id ? await doctorService.getById(doctorId) : own;
    if (!doctor) return { doctor: null, board: null };
    return {
      doctor: { id: doctor.id, name: doctor.name, department: doctor.department, branch: doctor.branch },
      board: await this.queueBoard({ doctorId: doctor.id, date }),
    };
  },

  /** Admin (front desk): calls a patient in to the doctor, today only. Checks them in if needed. */
  async callIn(id: string) {
    await settle({ _id: { $in: asIds([id]) } });
    const appointment = await appointmentRepository.findById(id);
    if (!appointment) throw AppError.notFound('Appointment not found');
    assertClinic(appointment);
    if (appointment.status === 'missed')
      throw AppError.badRequest('This patient missed their time: check them in first, then call them in');
    if (appointment.status !== 'booked' && appointment.status !== 'checked_in')
      throw AppError.badRequest(`A ${appointment.status.replace('_', ' ')} appointment can't be called in`);
    if (appointment.date !== hospitalToday())
      throw AppError.badRequest('Patients can only be called in on the appointment day');
    const updated = await appointmentRepository.callIn(id);
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated);
  },

  // --- Video consultations (used by the teleconsult module) -----------------------------------

  /**
   * Books a video consultation slot. With something to pay, the slot is held (pending_payment)
   * for `holdMinutes` while the patient pays online, but never past its start; free ones
   * (membership) are booked at once.
   */
  async bookVideo(
    input: {
      patientId: string;
      doctorId: string;
      date: string;
      time: string;
      familyMemberId?: string;
      notes?: string;
      intake?: Intake;
      membership?: MembershipChoice;
    },
    { holdMinutes, noticeMinutes = 0 }: { holdMinutes: number; noticeMinutes?: number },
    now = new Date(),
  ) {
    checkBookingWindow(input.date);
    const bookable = await doctorService.getBookable(input.doctorId);
    if (!bookable.offersVideo) throw AppError.badRequest('This doctor does not take video consultations');
    const { doctor, slots } = await computeSlots(input.doctorId, input.date, now);
    const slot = slots.find((s) => s.time === input.time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    assertNotice(new Date(slot.startsAt), noticeMinutes, now);
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');
    const startsAt = new Date(slot.startsAt);
    // A run-out hold on this slot no longer counts: release it so the unique index lets us in.
    await appointmentRepository.releaseExpiredHolds({ doctorId: input.doctorId, startsAt }, now);

    const forPerson = input.familyMemberId
      ? await familyService.forPerson(input.patientId, input.familyMemberId)
      : undefined;
    const membership = await membershipService.forBooking(input.patientId, {
      forFamily: Boolean(forPerson),
      choice: input.membership,
    });
    const followUp = await findFollowUp({
      patientId: input.patientId,
      doctorId: doctor.id,
      familyMemberId: input.familyMemberId,
    });
    const price = await takePrice(doctor.consultationFee, input.date, { membership, followUp });
    const free = price.fee === 0;
    const created = await appointmentRepository
      .create({
        patientId: input.patientId as unknown as Types.ObjectId,
        ...(forPerson && { forPerson }),
        doctorId: doctor.id as unknown as Types.ObjectId,
        branchId: doctor.branch.id as unknown as Types.ObjectId,
        departmentId: doctor.department.id as unknown as Types.ObjectId,
        ...(input.intake && { intake: input.intake }),
        mode: 'video',
        date: input.date,
        startsAt,
        endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
        token: await appointmentRepository.nextToken(doctor.id, input.date),
        ...price,
        priority: hasBenefit(membership?.benefits, 'priority_appointments'),
        paymentStatus: free ? 'waived' : 'unpaid',
        status: free ? 'booked' : 'pending_payment',
        ...(!free && {
          holdExpiresAt: new Date(Math.min(now.getTime() + holdMinutes * 60_000, startsAt.getTime())),
        }),
        ...(input.notes && { notes: input.notes }),
        bookedBy: 'patient',
      })
      .catch(async (err: unknown) => {
        if (price.usedFreeConsultation) await membershipService.releaseFreeConsultation(price.membershipId!);
        if (isDuplicateKeyError(err))
          throw AppError.conflict('This slot is no longer available, please pick another');
        throw err;
      });
    return created;
  },

  /** The stored booking (for the teleconsult module), or 404. */
  async getRecord(id: string) {
    const a = await appointmentRepository.findById(id);
    if (!a) throw AppError.notFound('Appointment not found');
    return a;
  },

  /** Several at once, by id, for lists (one query instead of one per row). */
  async getRecords(ids: string[]) {
    if (ids.length) await settle({ _id: { $in: asIds(ids) } });
    return new Map((await appointmentRepository.findByIds(ids)).map((a) => [a._id.toString(), a]));
  },

  toDto: (a: Appointment, validityDays?: number) => toAppointmentDto(a, validityDays),

  /** The worker's minute-by-minute run of the grace rule, over every branch, and the reminders. */
  async sweep(now = new Date()) {
    const settled = await settle({}, now);
    return { ...settled, reminded: await sendReminders(now) };
  },

  /** Tells the patient a hospital visit is booked, if it is and they weren't told yet. */
  announceBooked: (id: string) => announceBooked(id),

  /** Releases one video booking's run-out payment hold. True if it was released now. */
  async expireHold(id: string, now = new Date()) {
    return (await appointmentRepository.releaseExpiredHolds({ _id: id }, now)) > 0;
  },

  /** A refused payment: lets the held time go sooner, leaving a moment to try again. */
  shortenHold: (id: string, until: Date) => appointmentRepository.shortenHold(id, until),

  /** Moves a video booking through its lifecycle, only from the given statuses. Null if it moved meanwhile. */
  transitionVideo(
    id: string,
    from: AppointmentStatus[],
    to: AppointmentStatus,
    extra: Record<string, unknown> = {},
  ) {
    return this.transitionMode(id, 'video', from, to, extra);
  },

  /**
   * Moves a video consultation or a home visit (their own modules run them) through its lifecycle,
   * only from the given statuses. Cancelling lets the slot go and gives a free consultation back.
   * Null if it moved meanwhile.
   */
  async transitionMode(
    id: string,
    mode: Exclude<AppointmentMode, 'in_person'>,
    from: AppointmentStatus[],
    to: AppointmentStatus,
    extra: Record<string, unknown> = {},
  ) {
    const before = await appointmentRepository.findById(id);
    if (!before || before.mode !== mode || !from.includes(before.status)) return null;
    const cancelling = to === 'cancelled';
    // Missed (a home visit), or over: the slot is free for others.
    const letGo = cancelling || to === 'missed' || to === 'expired';
    const updated = await appointmentRepository.transition(id, from, {
      $set: {
        status: to,
        ...extra,
        ...(to === 'completed' && { completedAt: new Date() }),
        ...(letGo && { holdsSlot: false }),
        ...(cancelling && before.usedFreeConsultation && { usedFreeConsultation: false }),
      },
      ...(cancelling && { $unset: { holdExpiresAt: 1 } }),
    });
    // A free consultation (membership) goes back to the plan when the visit is cancelled.
    if (updated && cancelling && before.usedFreeConsultation && before.membershipId)
      await membershipService.releaseFreeConsultation(before.membershipId);
    return updated;
  },

  /** Sets the payment status of a booking (e.g. refunded). */
  async setPaymentStatus(id: string, paymentStatus: Appointment['paymentStatus']) {
    await appointmentRepository.updateById(id, { paymentStatus });
  },

  /**
   * Moves a video booking to another slot with the same doctor (it becomes booked again).
   * `countReschedule`: whether it counts toward the patient's limit.
   */
  async moveVideo(
    id: string,
    { date, time }: { date: string; time: string },
    {
      from,
      countReschedule,
      noticeMinutes = 0,
    }: { from: AppointmentStatus[]; countReschedule: boolean; noticeMinutes?: number },
  ) {
    const appointment = await this.getRecord(id);
    if (appointment.mode !== 'video' || !from.includes(appointment.status))
      throw AppError.badRequest('This consultation cannot be moved now');
    checkBookingWindow(date);
    if (countReschedule) checkFollowUpWindow(appointment, date);
    const doctorId = toAppointmentDto(appointment).doctor.id;
    const { doctor, slots } = await computeSlots(doctorId, date);
    const slot = slots.find((s) => s.time === time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    const startsAt = new Date(slot.startsAt);
    if (startsAt.getTime() === appointment.startsAt.getTime())
      throw AppError.badRequest('Pick a different time from the current one');
    assertNotice(startsAt, noticeMinutes);
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');
    await appointmentRepository.releaseExpiredHolds({ doctorId, startsAt });
    let updated: Appointment | null;
    try {
      updated = await appointmentRepository.moveModeSlot(
        id,
        'video',
        appointment.startsAt,
        from,
        {
          date,
          startsAt,
          endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
          token:
            date === appointment.date
              ? appointment.token
              : await appointmentRepository.nextToken(doctorId, date),
          ...(!appointment.originalStartsAt && { originalStartsAt: appointment.startsAt }),
        },
        countReschedule,
      );
    } catch (err) {
      if (isDuplicateKeyError(err))
        throw AppError.conflict('This slot is no longer available, please pick another');
      throw err;
    }
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return updated;
  },

  // --- Home visits (used by the home-visits module) ------------------------------------------

  /** A doctor's home-visit times on a date (see computeHomeSlots). */
  async homeAvailability(
    doctorId: string,
    date: string,
    rules: HomeSlotRules,
    exceptId?: string,
    now = new Date(),
  ) {
    checkBookingWindow(date);
    const { doctor, slots } = await computeHomeSlots(doctorId, date, rules, now, exceptId);
    return { doctor, slots };
  },

  /**
   * Books a home visit at one of the doctor's home-visit times. The consultation is priced like a
   * clinic visit (follow-up price, membership benefits); the home-visit fee is the home-visits
   * module's. `waitForPayment`: held (pending_payment) until `holdExpiresAt`, else booked at once.
   */
  async bookHomeVisit(
    input: {
      patientId: string;
      doctorId: string;
      date: string;
      time: string;
      familyMemberId?: string;
      notes?: string;
      intake?: Intake;
      /** The member ID chosen on the booking form, or "none"; left out, their own applies. */
      membership?: MembershipChoice;
    },
    rules: HomeSlotRules,
    { holdUntil, bookedBy }: { holdUntil: (startsAt: Date) => Date; bookedBy: 'patient' | 'admin' },
    now = new Date(),
  ) {
    checkBookingWindow(input.date);
    const { doctor, slots } = await computeHomeSlots(input.doctorId, input.date, rules, now);
    if (!doctor.offersHomeVisit) throw AppError.badRequest('This doctor does not make home visits');
    const slot = slots.find((s) => s.time === input.time);
    if (!slot) throw AppError.badRequest('The doctor does not make home visits at this time');
    if (!slot.available)
      throw AppError.conflict(
        'This time is no longer available (or too soon for a home visit), please pick another',
      );
    const startsAt = new Date(slot.startsAt);
    await appointmentRepository.releaseExpiredHolds({ doctorId: input.doctorId, startsAt }, now);
    const forPerson = input.familyMemberId
      ? await familyService.forPerson(input.patientId, input.familyMemberId)
      : undefined;
    const membership = await membershipService.forBooking(input.patientId, {
      forFamily: Boolean(forPerson),
      choice: input.membership,
    });
    const followUp = await findFollowUp({
      patientId: input.patientId,
      doctorId: doctor.id,
      familyMemberId: input.familyMemberId,
    });
    const price = await takePrice(doctor.consultationFee, input.date, { membership, followUp });
    return appointmentRepository
      .create({
        patientId: input.patientId as unknown as Types.ObjectId,
        ...(forPerson && { forPerson }),
        ...(input.intake && { intake: input.intake }),
        doctorId: doctor.id as unknown as Types.ObjectId,
        branchId: doctor.branch.id as unknown as Types.ObjectId,
        departmentId: doctor.department.id as unknown as Types.ObjectId,
        mode: 'home_visit',
        travelMinutes: rules.travelMinutes,
        date: input.date,
        startsAt,
        endsAt: new Date(startsAt.getTime() + rules.visitMinutes * 60_000),
        token: await appointmentRepository.nextToken(doctor.id, input.date),
        ...price,
        priority: false,
        // The home visit as a whole is paid (or not); this follows it.
        paymentStatus: 'unpaid',
        status: 'pending_payment',
        holdExpiresAt: holdUntil(startsAt),
        ...(input.notes && { notes: input.notes }),
        bookedBy,
      })
      .catch(async (err: unknown) => {
        if (price.usedFreeConsultation) await membershipService.releaseFreeConsultation(price.membershipId!);
        if (isDuplicateKeyError(err))
          throw AppError.conflict('This time is no longer available, please pick another');
        throw err;
      });
  },

  /**
   * Moves a home visit to another of the doctor's home-visit times (booked again). `from`: the
   * statuses it may be moved from; `countReschedule`: whether it counts toward the patient's limit.
   */
  async moveHomeVisit(
    id: string,
    { date, time }: { date: string; time: string },
    rules: HomeSlotRules,
    { from, countReschedule }: { from: AppointmentStatus[]; countReschedule: boolean },
  ) {
    const appointment = await this.getRecord(id);
    if (appointment.mode !== 'home_visit' || !from.includes(appointment.status))
      throw AppError.badRequest('This home visit cannot be moved now');
    checkBookingWindow(date);
    if (countReschedule) checkFollowUpWindow(appointment, date);
    const doctorId = toAppointmentDto(appointment).doctor.id;
    const { slots } = await computeHomeSlots(doctorId, date, rules, new Date(), id);
    const slot = slots.find((s) => s.time === time);
    if (!slot) throw AppError.badRequest('The doctor does not make home visits at this time');
    const startsAt = new Date(slot.startsAt);
    if (startsAt.getTime() === appointment.startsAt.getTime() && appointment.status !== 'missed')
      throw AppError.badRequest('Pick a different time from the current one');
    if (!slot.available) throw AppError.conflict('This time is no longer available, please pick another');
    await appointmentRepository.releaseExpiredHolds({ doctorId, startsAt });
    let updated: Appointment | null;
    try {
      updated = await appointmentRepository.moveModeSlot(
        id,
        'home_visit',
        appointment.startsAt,
        from,
        {
          date,
          startsAt,
          endsAt: new Date(startsAt.getTime() + rules.visitMinutes * 60_000),
          token:
            date === appointment.date
              ? appointment.token
              : await appointmentRepository.nextToken(doctorId, date),
          ...(!appointment.originalStartsAt && { originalStartsAt: appointment.startsAt }),
        },
        countReschedule,
      );
    } catch (err) {
      if (isDuplicateKeyError(err))
        throw AppError.conflict('This time is no longer available, please pick another');
      throw err;
    }
    if (!updated) throw AppError.conflict('This home visit was changed meanwhile, please try again');
    return updated;
  },

  /** Account deleted: the details typed on the booking form go, the visit record stays. */
  forgetIntake: (patientId: string) => appointmentRepository.forgetIntake(patientId),

  /** A patient's visits still to happen (for account deletion). */
  openForPatient: (patientId: string) => appointmentRepository.openForPatient(patientId, hospitalToday()),

  statusCounts: (filter: Record<string, unknown>) => appointmentRepository.statusCounts(filter),
  doctorQueues: (date: string, branchId?: string) => appointmentRepository.doctorQueues(date, branchId),
};
