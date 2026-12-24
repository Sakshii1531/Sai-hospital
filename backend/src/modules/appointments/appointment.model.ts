import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';
import { intakeSubSchema, type Intake } from '../intake/index.js';

/**
 * pending_payment: a video consultation whose slot is held while the patient pays online
 * (until holdExpiresAt); it becomes booked once the payment is verified.
 * missed: a hospital visit nobody checked in for within the grace minutes after its time
 * (Settings). Its slot is let go, nothing else moves. Until validUntil the patient can pick
 * another free slot at no charge, or walk in and join that day's queue.
 * expired: missed, and validUntil passed without either. Final.
 * no_show: a video consultation the patient did not join (and hospital visits marked so before
 * "missed" existed).
 */
export const APPOINTMENT_STATUSES = [
  'pending_payment',
  'booked',
  'checked_in',
  'completed',
  'cancelled',
  'missed',
  'expired',
  'no_show',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/**
 * in_person: a clinic visit (front desk, live queue). video: an online video consultation.
 * home_visit: the doctor goes to the patient's home (the home-visits module runs it: its own time
 * windows, dispatch status and payment; never in the front desk or the live queue).
 */
export const APPOINTMENT_MODES = ['in_person', 'video', 'home_visit'] as const;
export type AppointmentMode = (typeof APPOINTMENT_MODES)[number];

/** Clinic visits only: what the front desk, the live queue and the grace rule work on. Older visits have no mode. */
export const CLINIC_ONLY = { $nin: ['video', 'home_visit'] } as const;

/** Why a video booking was cancelled when its payment hold ran out (a late payment may revive it). */
export const HOLD_EXPIRED_REASON = 'Payment not completed in time';

/** `waived`: nothing to pay (e.g. a free consultation from a membership). */
export const PAYMENT_STATUSES = ['unpaid', 'paid', 'waived', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface Appointment {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  /** Set when the visit is for one of the patient's family members, not the account holder. */
  forPerson?: ForPerson;
  /** The details typed on the booking form (bookings made in the app since it asks for them). */
  intake?: Intake;
  doctorId: Types.ObjectId;
  branchId: Types.ObjectId;
  departmentId: Types.ObjectId;
  /** Booked together with lab tests (see the bookings module). */
  combinedBookingId?: Types.ObjectId;
  mode: AppointmentMode;
  /**
   * Home visits: travel time before and after the visit, during which the doctor can't be
   * booked at the clinic (or at another home).
   */
  travelMinutes?: number;
  /** pending_payment only: when the held slot is released if the payment hasn't come in. */
  holdExpiresAt?: Date;
  /** Hospital-local calendar date ("2026-12-09"), for daily queues and tokens. */
  date: string;
  startsAt: Date;
  endsAt: Date;
  token: number;
  /** Doctor's fee at booking time. */
  baseFee: number;
  /** Follow-up or membership discount in rupees. */
  discount: number;
  /** What the patient pays: baseFee - discount. */
  fee: number;
  /** Membership whose benefit was applied, if any. */
  membershipId?: Types.ObjectId;
  usedFreeConsultation: boolean;
  /** Booked by a member with the priority-appointments benefit: served first. */
  priority: boolean;
  paymentStatus: PaymentStatus;
  status: AppointmentStatus;
  /** True while the appointment occupies its slot; false once cancelled or checked in on a later day. */
  holdsSlot: boolean;
  notes?: string;
  cancelReason?: string;
  /** How many times the visit was moved to another slot (patients may do this a few times). */
  rescheduleCount: number;
  /** The original slot, kept after the first reschedule. */
  originalStartsAt?: Date;
  /** When the front desk called the patient in to the doctor (the live queue's "now serving"). */
  calledAt?: Date;
  /**
   * The slot the patient missed, when the front desk checked them in on a later day (within the
   * hospital's validity period). The visit then moves to that day's queue.
   */
  missedSlotAt?: Date;
  /** When the front desk last undid a check-in: the grace minutes start again from there. */
  checkInUndoneAt?: Date;
  /** When the front desk called a patient who missed their slot (clears the "call back" list). */
  followedUpAt?: Date;
  /** When the visit was marked missed (by the grace rule, or by the front desk). */
  missedAt?: Date;
  /**
   * The last day (hospital date) the booking can still be used, set when it is first missed:
   * its date plus the validity days of that moment. A slot picked again keeps it, so missing
   * again never makes a booking last longer.
   */
  validUntil?: string;
  /** When the visit was marked done. */
  completedAt?: Date;
  /** When the patient was told that it is complete. */
  completionNotifiedAt?: Date;
  /** When the patient was told the visit is booked (once: payment confirmations can repeat). */
  confirmationSentAt?: Date;
  /** When the reminder before the visit went out (cleared when it moves to another time). */
  reminderSentAt?: Date;
  /** The visit's doctor wrote a prescription (kept by the visits module), advising this follow-up. */
  hasPrescription?: boolean;
  followUpDate?: string;
  /** This booking is the follow-up of that visit, at the hospital's follow-up price until this date. */
  followUpOf?: Types.ObjectId;
  followUpValidUntil?: string;
  /** The patient's rating of the visit. */
  feedback?: { rating: number; comment?: string; at: Date };
  bookedBy: 'patient' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<Appointment>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    intake: { type: intakeSubSchema },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    combinedBookingId: { type: Schema.Types.ObjectId, ref: 'CombinedBooking' },
    mode: { type: String, enum: APPOINTMENT_MODES, default: 'in_person' },
    travelMinutes: { type: Number, min: 0 },
    holdExpiresAt: { type: Date },
    date: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    token: { type: Number, required: true },
    baseFee: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    fee: { type: Number, required: true, min: 0 },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership' },
    usedFreeConsultation: { type: Boolean, default: false },
    priority: { type: Boolean, default: false },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'unpaid' },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'booked' },
    holdsSlot: { type: Boolean, default: true },
    notes: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    rescheduleCount: { type: Number, default: 0, min: 0 },
    originalStartsAt: { type: Date },
    calledAt: { type: Date },
    missedSlotAt: { type: Date },
    checkInUndoneAt: { type: Date },
    followedUpAt: { type: Date },
    missedAt: { type: Date },
    validUntil: { type: String },
    completedAt: { type: Date },
    completionNotifiedAt: { type: Date },
    confirmationSentAt: { type: Date },
    reminderSentAt: { type: Date },
    hasPrescription: { type: Boolean },
    followUpDate: { type: String },
    followUpOf: { type: Schema.Types.ObjectId, ref: 'Appointment' },
    followUpValidUntil: { type: String },
    feedback: {
      type: new Schema(
        {
          rating: { type: Number, required: true, min: 1, max: 5 },
          comment: { type: String, trim: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
    bookedBy: { type: String, enum: ['patient', 'admin'], required: true },
  },
  { timestamps: true },
);

// The database itself guarantees a slot can't be double-booked, even under concurrent requests.
appointmentSchema.index(
  { doctorId: 1, startsAt: 1 },
  { unique: true, partialFilterExpression: { holdsSlot: true }, name: 'one_booking_per_slot' },
);
// One follow-up per visit at the follow-up price, even when two are booked at the same moment.
appointmentSchema.index(
  { followUpOf: 1 },
  {
    unique: true,
    partialFilterExpression: { followUpOf: { $exists: true }, holdsSlot: true },
    name: 'one_follow_up_per_visit',
  },
);
appointmentSchema.index({ patientId: 1, startsAt: -1 });
appointmentSchema.index({ branchId: 1, date: 1, status: 1 });
appointmentSchema.index({ doctorId: 1, date: 1 });
appointmentSchema.index({ status: 1, date: 1 });
// The grace sweep: booked visits whose time is past.
appointmentSchema.index({ status: 1, startsAt: 1 });

export const AppointmentModel = model<Appointment>('Appointment', appointmentSchema);

/** The last queue token given for one doctor's day ("<doctorId>:<YYYY-MM-DD>"), counted up atomically. */
interface TokenCounter {
  _id: string;
  seq: number;
}
const tokenCounterSchema = new Schema<TokenCounter>({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});
export const TokenCounterModel = model<TokenCounter>('AppointmentTokenCounter', tokenCounterSchema);
