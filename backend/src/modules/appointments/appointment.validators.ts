import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema, timeSchema } from '../../core/http/schemas.js';
import { ForMemberSchema } from '../family/index.js';
import { bookingSessionSchema, IntakeSchema, intakeSchema } from '../intake/index.js';
import { membershipChoiceSchema } from '../memberships/index.js';
import { APPOINTMENT_MODES, APPOINTMENT_STATUSES, PAYMENT_STATUSES } from './appointment.model.js';

export const AppointmentSchema = z.object({
  id: z.string(),
  /** Short number the patient can read out at the reception, e.g. "APT-5F2A9C01". */
  bookingNo: z.string(),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  /** Who the visit is for, when it's one of the patient's family members. */
  forMember: ForMemberSchema.optional(),
  /** The patient's details as typed on the booking form. */
  intake: IntakeSchema.optional(),
  doctor: nameRefSchema,
  branch: nameRefSchema,
  department: nameRefSchema,
  /** in_person: clinic visit · video: online video consultation · home_visit: the doctor visits the patient's home. */
  mode: z.enum(APPOINTMENT_MODES),
  /** pending_payment only: when the held slot is released if the payment hasn't come in. */
  holdExpiresAt: z.string().optional(),
  date: z.string(),
  time: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  token: z.number().int(),
  baseFee: z.number().int(),
  discount: z.number().int(),
  fee: z.number().int(),
  freeConsultation: z.boolean(),
  /** Booked at the hospital's follow-up price, which is good until this date. */
  followUpPrice: z.object({ validUntil: z.string() }).optional(),
  priority: z.boolean(),
  paymentStatus: z.enum(PAYMENT_STATUSES),
  status: z.enum(APPOINTMENT_STATUSES),
  notes: z.string().optional(),
  cancelReason: z.string().optional(),
  rescheduleCount: z.number().int(),
  /** Whether the patient may still move this visit themselves. */
  canReschedule: z.boolean(),
  /** The first slot booked, when the visit was rescheduled. */
  originalStartsAt: z.string().optional(),
  /** When the front desk called the patient in to the doctor. */
  calledAt: z.string().optional(),
  /**
   * Booked, missed or no-show visits: the last day the patient can still be checked in (the
   * appointment date plus the hospital's validity days; for a missed visit, fixed when it was
   * missed). A later check-in moves the visit into that day's queue.
   */
  checkInUntil: z.string().optional(),
  /** When the visit was marked missed (not checked in within the grace minutes). */
  missedAt: z.string().optional(),
  /**
   * Missed visits, and those given a new time after missing: the last day the booking can be
   * used, for a new time (free) or a walk-in at the reception.
   */
  validUntil: z.string().optional(),
  /** The slot the patient missed, when they were checked in on a later day. */
  missedSlotAt: z.string().optional(),
  /** When the front desk called the patient about the missed slot. */
  followedUpAt: z.string().optional(),
  /** When the visit was marked done. */
  completedAt: z.string().optional(),
  /** Until when marking it done can be undone, right after it. */
  undoUntil: z.string().optional(),
  /** Hospital visits: see GET /visits/{id}. */
  hasPrescription: z.boolean().optional(),
  followUpDate: z.string().optional(),
  /** The patient's rating of the visit. */
  feedback: z.object({ rating: z.number().int(), comment: z.string().optional(), at: z.string() }).optional(),
  /** Booked together with lab tests: see GET /bookings/{id}. */
  combinedBookingId: z.string().optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
});
export type AppointmentDto = z.infer<typeof AppointmentSchema>;

export const SlotSchema = z.object({ time: z.string(), startsAt: z.string(), available: z.boolean() });
export const AvailabilitySchema = z.object({
  doctorId: z.string(),
  date: z.string(),
  slotMinutes: z.number().int(),
  fee: z.number().int(),
  slots: z.array(SlotSchema),
});
export type AvailabilityDto = z.infer<typeof AvailabilitySchema>;

/** The longest notice online consultations can ask for: two days. */
export const MAX_NOTICE_MINUTES = 2 * 24 * 60;

export const availabilityQuerySchema = z.object({
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  /** Online consultations: slots starting sooner than this are not available. */
  noticeMinutes: z.coerce.number().int().min(0).max(MAX_NOTICE_MINUTES).optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

/** What the booking form sends with every kind of booking. */
export const bookingFormFields = {
  intake: intakeSchema.optional(),
  /** The member ID to use, or "none". Left out: the patient's membership applies by itself. */
  membership: membershipChoiceSchema.optional(),
  /** Ties the booking to the unfinished one saved under this session (see /leads/session). */
  leadSessionId: bookingSessionSchema.optional(),
};

export const bookAppointmentSchema = z.object({
  ...bookingFormFields,
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  time: timeSchema,
  notes: z.string().trim().max(500).optional(),
  /** Admins booking at the front desk pass the patient; patients always book for themselves. */
  patientId: objectIdSchema.optional(),
  /** Book for one of the patient's family members instead of the account holder. */
  familyMemberId: objectIdSchema.optional(),
});
export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;

/** What a booking would cost the patient. Admins pass the patient; patients ask for themselves. */
export const quoteQuerySchema = z.object({
  membership: membershipChoiceSchema.optional(),
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  patientId: objectIdSchema.optional(),
  familyMemberId: objectIdSchema.optional(),
});
export type QuoteQuery = z.infer<typeof quoteQuerySchema>;

export const QuoteSchema = z.object({
  baseFee: z.number().int(),
  discount: z.number().int(),
  fee: z.number().int(),
  /** Why it is less than the doctor's fee, if it is. */
  reason: z.enum(['standard', 'follow_up', 'membership_free', 'membership_discount']),
  /** A follow-up price the patient is entitled to, whether or not the chosen date is within it. */
  followUp: z
    .object({
      visitDate: z.string(),
      validUntil: z.string(),
      charge: z.enum(['discounted', 'free']),
      discountPercent: z.number().int(),
    })
    .optional(),
});
export type QuoteDto = z.infer<typeof QuoteSchema>;

/**
 * upcoming: still to happen · completed: done · cancelled: cancelled, missed or never attended ·
 * past: completed and cancelled together.
 */
export const APPOINTMENT_SCOPES = ['upcoming', 'completed', 'cancelled', 'past'] as const;
export const myAppointmentsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(APPOINTMENT_SCOPES).default('upcoming'),
  /** "true": leave out visits booked together with lab tests (GET /bookings/mine lists those). */
  standalone: z.enum(['true']).optional(),
});
export type MyAppointmentsQuery = z.infer<typeof myAppointmentsQuerySchema>;

export const listAppointmentsQuerySchema = paginationQuerySchema.extend({
  branchId: objectIdSchema.optional(),
  doctorId: objectIdSchema.optional(),
  patientId: objectIdSchema.optional(),
  date: dateOnlySchema.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  mode: z.enum(APPOINTMENT_MODES).optional(),
});
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;

/** Missed visits the front desk should call: booked, slot over, still valid, not called yet. */
export const missedAppointmentsQuerySchema = z.object({ branchId: objectIdSchema.optional() });
export type MissedAppointmentsQuery = z.infer<typeof missedAppointmentsQuerySchema>;

export const MissedAppointmentsSchema = z.object({
  items: z.array(AppointmentSchema),
  total: z.number().int(),
  /** The hospital's setting: days after the appointment date a booking stays valid. */
  validityDays: z.number().int(),
});
export type MissedAppointmentsDto = z.infer<typeof MissedAppointmentsSchema>;

/** Patients' ratings of their visits: for the hospital only, never published. */
export const DoctorRatingSummarySchema = z.object({
  doctorId: z.string(),
  /** Average stars, to one decimal. */
  average: z.number(),
  count: z.number().int(),
});
export const DoctorRatingsSummarySchema = z.object({ doctors: z.array(DoctorRatingSummarySchema) });
export type DoctorRatingsSummaryDto = z.infer<typeof DoctorRatingsSummarySchema>;

export const doctorRatingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type DoctorRatingsQuery = z.infer<typeof doctorRatingsQuerySchema>;

export const DoctorRatingsSchema = z.object({
  average: z.number(),
  count: z.number().int(),
  /** The newest rated visits (each with its feedback). */
  items: z.array(AppointmentSchema),
});
export type DoctorRatingsDto = z.infer<typeof DoctorRatingsSchema>;

export const cancelAppointmentSchema = z
  .object({ reason: z.string().trim().max(300).optional() })
  .default({}); // the body is optional
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;

export const rescheduleAppointmentSchema = z.object({ date: dateOnlySchema, time: timeSchema });
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;

export const updateAppointmentStatusSchema = z.object({
  /**
   * "booked" undoes a no-show. "missed" (or "no_show", its older name, for a hospital visit):
   * the patient did not come; the slot is let go and the booking stays usable for the validity days.
   */
  status: z.enum(['booked', 'checked_in', 'completed', 'cancelled', 'missed', 'no_show']),
  reason: z.string().trim().max(300).optional(),
});
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;

export const QUEUE_PHASES = ['upcoming', 'waiting', 'your_turn', 'done', 'missed', 'closed'] as const;

/** Where a patient's visit stands in the doctor's queue today. */
export const QueueStatusSchema = z.object({
  appointmentId: z.string(),
  token: z.number().int(),
  date: z.string(),
  /**
   * upcoming: not today yet · waiting: in the queue · your_turn: called in to the doctor ·
   * done: consultation completed · missed: not checked in in time (can be moved, or walked in)
   * · closed: cancelled, expired, no-show or a past day
   */
  phase: z.enum(QUEUE_PHASES),
  checkedIn: z.boolean(),
  /**
   * Waiting today without having checked in: the last moment to check in at the reception
   * (appointment time + the grace minutes) before the visit is marked missed.
   */
  checkInBy: z.string().nullable(),
  /** Token of the patient with the doctor now, if anyone has been called in. */
  nowServingToken: z.number().int().nullable(),
  /** Patients still waiting before this one (null unless waiting today). */
  ahead: z.number().int().nullable(),
  /** Estimated time the patient will be called (null unless waiting today; null once late, not checked in). */
  expectedAt: z.string().nullable(),
  /** When the patient was called in to the doctor (only during `your_turn`). */
  startedAt: z.string().nullable(),
  /** How long a consultation with this doctor usually takes (null unless in today's queue). */
  slotMinutes: z.number().int().nullable(),
  updatedAt: z.string(),
});
export type QueueStatusDto = z.infer<typeof QueueStatusSchema>;

/** The front desk's live queue for one doctor on one day. */
export const QueueBoardSchema = z.object({
  doctor: nameRefSchema,
  date: z.string(),
  slotMinutes: z.number().int(),
  /** The appointment with the doctor now. */
  nowServingId: z.string().nullable(),
  /** Who "Call next" would call: checked-in priority members first, then by time. */
  nextId: z.string().nullable(),
  summary: z.object({
    waiting: z.number().int(),
    arrived: z.number().int(),
    completed: z.number().int(),
    noShow: z.number().int(),
  }),
  /** The day's visits by time, cancelled ones left out. */
  entries: z.array(AppointmentSchema),
});
export type QueueBoardDto = z.infer<typeof QueueBoardSchema>;

/** The signed-in doctor's own day; both null when the account isn't linked to a doctor. */
export const MyDaySchema = z.object({
  doctor: nameRefSchema.extend({ department: nameRefSchema, branch: nameRefSchema }).nullable(),
  board: QueueBoardSchema.nullable(),
});
export type MyDayDto = z.infer<typeof MyDaySchema>;

/** Defaults to today (hospital time). */
export const myDayQuerySchema = z.object({
  date: dateOnlySchema.optional(),
  /** Another doctor's day, for accounts that may see every appointment. Defaults to the account's own. */
  doctorId: objectIdSchema.optional(),
});
export type MyDayQuery = z.infer<typeof myDayQuerySchema>;

export const queueBoardQuerySchema = z.object({
  doctorId: objectIdSchema,
  /** Defaults to today (hospital time). */
  date: dateOnlySchema.optional(),
});
export type QueueBoardQuery = z.infer<typeof queueBoardQuerySchema>;
