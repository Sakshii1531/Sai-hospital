import { Schema, model, type Types } from 'mongoose';

import { includedTestSchema, type IncludedTest } from '../diagnostics/index.js';
import { forPersonSchema, type ForPerson } from '../family/index.js';
import { intakeSubSchema, type Intake } from '../intake/index.js';
import { addressFieldDefinitions, type AddressFields } from './address.model.js';

/**
 * The life of a booking:
 *
 *   pending_payment ─(paid)→ confirmed ─(approve)→ approved ─(assign)→ assigned → on_the_way → reached
 *   (cash on collection starts at confirmed)                                                        │
 *   reached → collected | partially_collected → at_lab → processing → partial_report → completed
 *   any visit stage → collection_failed → (reschedule) → approved …
 *   lab rejects a sample / some not collected → recollection_required → (reschedule) → approved …
 *   payment arrives after the slot was released and it is now full → reschedule_required
 *   ends early: cancelled, rejected (by the hospital), expired (online payment never completed)
 *   collection_failed → moved_to_lab: the patient gives the sample at the hospital lab instead
 *   (a lab order, within the lab validity days, the tests already paid for)
 */
export const BOOKING_STATUSES = [
  'pending_payment',
  'confirmed',
  'approved',
  'assigned',
  'on_the_way',
  'reached',
  'collected',
  'partially_collected',
  'collection_failed',
  'at_lab',
  'processing',
  'recollection_required',
  'partial_report',
  'completed',
  'reschedule_required',
  'moved_to_lab',
  'cancelled',
  'rejected',
  'expired',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_MODES = ['online', 'cash_on_collection'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const BOOKING_PAYMENT_STATUSES = [
  'unpaid',
  'paid',
  'refund_pending',
  'partially_refunded',
  'refunded',
] as const;
export type BookingPaymentStatus = (typeof BOOKING_PAYMENT_STATUSES)[number];

/** Why a technician could not collect. */
export const FAILURE_REASONS = [
  'patient_unavailable',
  'incorrect_address',
  'patient_refused',
  'fasting_not_followed',
  'collection_unsuccessful',
  'other',
] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

/** Test details copied at booking, so catalogue changes don't rewrite past bookings. */
export interface BookingItem {
  testId: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  sampleType: string;
  preparation?: string;
  fastingHours?: number;
  turnaroundHours: number;
  price: number;
  /** A package: the tests it is made of, as they were when it was booked. */
  includes?: IncludedTest[];
}

export interface PatientDetails {
  name: string;
  phone: string;
  gender: 'male' | 'female' | 'other';
  /** One of the two is always there: patients who only know their age give that. */
  dateOfBirth?: string;
  age?: number;
}

export interface Pricing {
  subtotal: number;
  discount: number;
  collectionCharge: number;
  taxPercent: number;
  tax: number;
  total: number;
}

export type BookingAddress = AddressFields & { addressId?: Types.ObjectId };

export interface HomeCollectionBooking {
  _id: Types.ObjectId;
  bookingNo: string;
  /** Sent by the client per booking attempt: a repeated request returns the same booking. */
  idempotencyKey: string;
  patientId: Types.ObjectId;
  forPerson?: ForPerson;
  /** "self" or the family member's id: one person cannot hold two bookings at the same time. */
  personKey: string;
  patientDetails: PatientDetails;
  /** The details typed on the booking form. */
  intake?: Intake;
  address: BookingAddress;
  areaName: string;
  branchId: Types.ObjectId;
  items: BookingItem[];
  pricing: Pricing;
  membershipId?: Types.ObjectId;
  /** Hospital date and window of the visit. */
  date: string;
  slotStart: string;
  slotEnd: string;
  startsAt: Date;
  endsAt: Date;
  /** Counts against the window's capacity (and the person's one-booking-per-window rule). */
  holdsSlot: boolean;
  /** Counts against the technician's one-visit-per-window rule. */
  holdsTechnician: boolean;
  /** Online payment must arrive before this, or the slot is released. */
  holdExpiresAt?: Date;
  status: BookingStatus;
  paymentMode: PaymentMode;
  paymentStatus: BookingPaymentStatus;
  /** Whole rupees received, and refunds requested so far (never more than received). */
  paidAmount: number;
  refundedAmount: number;
  technicianId?: Types.ObjectId;
  assignedAt?: Date;
  /** 1 for the first visit; more when a sample had to be collected again. */
  visit: number;
  /** Changes of date the patient asked for (limited by policy). */
  rescheduleCount: number;
  delay?: { etaMinutes: number; note?: string; at: Date };
  collectionCheck?: {
    identityVerified: boolean;
    idProofType?: string;
    preparationFollowed: boolean;
    at: Date;
  };
  failure?: { reason: FailureReason; note?: string; at: Date };
  /**
   * Shown to the patient only: the technician asks for it before taking the samples, when the
   * hospital turned that on. Older bookings have none.
   */
  collectionOtp?: string;
  /** moved_to_lab: the hospital lab order that took over. */
  labOrderId?: Types.ObjectId;
  labOrderNo?: string;
  /** Booked together with a doctor (see bookings): one payment, each part its own way. */
  combinedBookingId?: Types.ObjectId;
  cancellation?: { reason: string; by: 'patient' | 'admin' | 'system'; at: Date };
  /** When every report should be ready (latest turnaround after collection). */
  expectedReportAt?: Date;
  /** When every report was approved (status completed). */
  completedAt?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<BookingItem>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'DiagnosticTest', required: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    category: { type: String, required: true },
    sampleType: { type: String, required: true },
    preparation: { type: String },
    fastingHours: { type: Number },
    turnaroundHours: { type: Number, required: true },
    price: { type: Number, required: true, min: 0 },
    includes: { type: [includedTestSchema], default: undefined },
  },
  { _id: false },
);

const bookingSchema = new Schema<HomeCollectionBooking>(
  {
    bookingNo: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    personKey: { type: String, required: true },
    patientDetails: {
      type: new Schema<PatientDetails>(
        {
          name: { type: String, required: true },
          phone: { type: String, required: true },
          gender: { type: String, enum: ['male', 'female', 'other'], required: true },
          dateOfBirth: { type: String },
          age: { type: Number, min: 0 },
        },
        { _id: false },
      ),
      required: true,
    },
    intake: { type: intakeSubSchema },
    address: {
      type: new Schema<BookingAddress>(
        { ...addressFieldDefinitions, addressId: { type: Schema.Types.ObjectId } },
        { _id: false },
      ),
      required: true,
    },
    areaName: { type: String, required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    items: { type: [itemSchema], required: true },
    pricing: {
      type: new Schema<Pricing>(
        {
          subtotal: Number,
          discount: Number,
          collectionCharge: Number,
          taxPercent: Number,
          tax: Number,
          total: Number,
        },
        { _id: false },
      ),
      required: true,
    },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership' },
    date: { type: String, required: true },
    slotStart: { type: String, required: true },
    slotEnd: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    holdsSlot: { type: Boolean, default: true },
    holdsTechnician: { type: Boolean, default: false },
    holdExpiresAt: { type: Date },
    status: { type: String, enum: BOOKING_STATUSES, required: true },
    paymentMode: { type: String, enum: PAYMENT_MODES, required: true },
    paymentStatus: { type: String, enum: BOOKING_PAYMENT_STATUSES, default: 'unpaid' },
    combinedBookingId: { type: Schema.Types.ObjectId, ref: 'CombinedBooking' },
    paidAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    technicianId: { type: Schema.Types.ObjectId, ref: 'Technician' },
    assignedAt: { type: Date },
    visit: { type: Number, default: 1 },
    rescheduleCount: { type: Number, default: 0 },
    delay: { type: new Schema({ etaMinutes: Number, note: String, at: Date }, { _id: false }) },
    collectionCheck: {
      type: new Schema(
        { identityVerified: Boolean, idProofType: String, preparationFollowed: Boolean, at: Date },
        { _id: false },
      ),
    },
    failure: {
      type: new Schema(
        { reason: { type: String, enum: FAILURE_REASONS }, note: String, at: Date },
        { _id: false },
      ),
    },
    cancellation: {
      type: new Schema(
        { reason: String, by: { type: String, enum: ['patient', 'admin', 'system'] }, at: Date },
        { _id: false },
      ),
    },
    expectedReportAt: { type: Date },
    completedAt: { type: Date },
    collectionOtp: { type: String },
    labOrderId: { type: Schema.Types.ObjectId, ref: 'LabOrder' },
    labOrderNo: { type: String },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

// A retried request (double tap, network retry) finds the booking it already made.
bookingSchema.index({ patientId: 1, idempotencyKey: 1 }, { unique: true });
// One booking per person per window.
bookingSchema.index(
  { patientId: 1, personKey: 1, startsAt: 1 },
  { unique: true, partialFilterExpression: { holdsSlot: true }, name: 'one_booking_per_person_per_slot' },
);
// A technician is in one home per window.
bookingSchema.index(
  { technicianId: 1, startsAt: 1 },
  {
    unique: true,
    partialFilterExpression: { holdsTechnician: true },
    name: 'one_visit_per_technician_per_slot',
  },
);
bookingSchema.index({ patientId: 1, createdAt: -1 });
bookingSchema.index({ status: 1, date: 1 });
bookingSchema.index({ branchId: 1, date: 1 });
bookingSchema.index({ technicianId: 1, date: 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });

export const HomeCollectionBookingModel = model<HomeCollectionBooking>(
  'HomeCollectionBooking',
  bookingSchema,
);

/**
 * Bookings taken per branch, date and window. Reserving increments it only while it is below
 * capacity, in one atomic operation, so simultaneous bookings can never overfill a window.
 */
export interface SlotCounter {
  _id: Types.ObjectId;
  branchId: Types.ObjectId;
  date: string;
  start: string;
  booked: number;
}

const slotCounterSchema = new Schema<SlotCounter>({
  branchId: { type: Schema.Types.ObjectId, required: true },
  date: { type: String, required: true },
  start: { type: String, required: true },
  booked: { type: Number, default: 0, min: 0 },
});
slotCounterSchema.index({ branchId: 1, date: 1, start: 1 }, { unique: true });

export const SlotCounterModel = model<SlotCounter>('HomeCollectionSlot', slotCounterSchema);
