import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';

/**
 * Where a doctor's home visit stands. It is kept apart from the appointment's own status (the
 * appointment holds the doctor's time, the price and, once the doctor is at the door, the visit
 * itself with its prescription), so the clinic's queue and rules never see it.
 *
 * pending_payment: the time is held while the patient pays online (until holdExpiresAt)
 * booked:          paid; waiting for the hospital to confirm the route
 * confirmed:       the hospital confirmed it (and the route)
 * on_the_way:      the doctor left for the patient's home
 * reached:         the doctor is there and checked the patient's 4-digit code
 * completed:       marked done (by the doctor, with the prescription)
 * missed:          it did not happen, on the patient's side (not home) or the hospital's (the doctor
 *                  could not come, a schedule change): usable until miss.validUntil
 * cancelled:       by the patient or the hospital, or not paid in time
 * expired:         missed, and not used by miss.validUntil
 */
export const HOME_VISIT_STATUSES = [
  'pending_payment',
  'booked',
  'confirmed',
  'on_the_way',
  'reached',
  'completed',
  'missed',
  'cancelled',
  'expired',
] as const;
export type HomeVisitStatus = (typeof HOME_VISIT_STATUSES)[number];

/** Nothing more happens to these. */
export const CLOSED_STATUSES: HomeVisitStatus[] = ['completed', 'cancelled', 'expired'];

export const MISSED_BY = ['patient', 'hospital'] as const;
export type MissedBy = (typeof MISSED_BY)[number];

/** Why money is kept when a visit is called off: one fee at most, never two. */
export const FEE_REASONS = ['late_cancellation', 'missed_visit'] as const;
export type FeeReason = (typeof FEE_REASONS)[number];

/** Where the home-visit fee came from: the doctor's own, the patient's area's, or the hospital's default. */
export const FEE_SOURCES = ['doctor', 'area', 'default'] as const;
export type FeeSource = (typeof FEE_SOURCES)[number];

export const HOME_VISIT_PAYMENT_STATUSES = ['unpaid', 'paid', 'waived', 'refunded'] as const;
export type HomeVisitPaymentStatus = (typeof HOME_VISIT_PAYMENT_STATUSES)[number];

export type Actor = 'patient' | 'doctor' | 'staff' | 'system';

export interface HomeVisitAddress {
  label: string;
  houseNo: string;
  street: string;
  locality: string;
  city: string;
  state?: string;
  pincode: string;
  landmark?: string;
}

export interface HomeVisitEvent {
  at: Date;
  type: string;
  by: Actor;
  note?: string;
}

export interface HomeVisit {
  _id: Types.ObjectId;
  /** "HV-7KQ2XA9C": what the patient and the hospital refer to. */
  visitNo: string;
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  forPerson?: ForPerson;
  doctorId: Types.ObjectId;
  branchId: Types.ObjectId;
  status: HomeVisitStatus;
  /** Copied from the appointment (and kept in step when moved), for lists and sweeps. */
  date: string;
  startsAt: Date;
  holdExpiresAt?: Date;
  address: HomeVisitAddress;
  /** Where the home is, when the patient shared it: the doctor's map pin. */
  location?: { latitude: number; longitude: number };
  contactPhone: string;
  symptoms: string;
  notes?: string;
  pricing: {
    /** The consultation as on the appointment: the doctor's fee, less a follow-up or membership discount. */
    consultationBase: number;
    discount: number;
    consultationFee: number;
    homeVisitFee: number;
    feeSource: FeeSource;
    total: number;
  };
  paymentStatus: HomeVisitPaymentStatus;
  /** Given when the visit is confirmed by its payment; the doctor asks for it at the door. */
  verificationCode?: string;
  codeAttempts: number;
  codeVerifiedAt?: Date;
  /** The hospital let the doctor in without the code (e.g. the patient's phone was lost). */
  codeOverride?: { reason: string; by: Types.ObjectId; at: Date };
  routeNote?: string;
  confirmedAt?: Date;
  onTheWayAt?: Date;
  reachedAt?: Date;
  completedAt?: Date;
  /** Set while missed (kept after, for the record). */
  miss?: { by: MissedBy; reason: string; at: Date; validUntil: string };
  /**
   * The missed-visit fee, once the patient missed a visit (not home): moving it to a new time is
   * free, but calling it off or letting it lapse keeps this one fee (never another on top).
   */
  missedFeeOwed?: number;
  /** Reminders that a missed visit can still be used: the day after, and on its last day. */
  remindedAt?: Date;
  lastDayRemindedAt?: Date;
  cancellation?: {
    by: Actor;
    reason: string;
    /** What the hospital keeps: one fee at most. */
    fee: number;
    feeReason?: FeeReason;
    /** What went back to the patient when it was called off. */
    refund: number;
    at: Date;
  };
  /** Moves the patient made themselves (limited); moves after a miss are not counted. */
  rescheduleCount: number;
  /** A home sample collection booked with this visit: its own record, its own way. */
  homeCollectionBookingId?: Types.ObjectId;
  events: HomeVisitEvent[];
  createdAt: Date;
  updatedAt: Date;
}

const addressSchema = new Schema<HomeVisitAddress>(
  {
    label: { type: String, required: true, trim: true },
    houseNo: { type: String, required: true, trim: true },
    street: { type: String, required: true, trim: true },
    locality: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, trim: true },
    pincode: { type: String, required: true, trim: true },
    landmark: { type: String, trim: true },
  },
  { _id: false },
);

const homeVisitSchema = new Schema<HomeVisit>(
  {
    visitNo: { type: String, required: true, unique: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    status: { type: String, enum: HOME_VISIT_STATUSES, required: true },
    date: { type: String, required: true },
    startsAt: { type: Date, required: true },
    holdExpiresAt: { type: Date },
    address: { type: addressSchema, required: true },
    location: {
      type: new Schema(
        { latitude: { type: Number, required: true }, longitude: { type: Number, required: true } },
        { _id: false },
      ),
    },
    contactPhone: { type: String, required: true, trim: true },
    symptoms: { type: String, required: true, trim: true },
    notes: { type: String, trim: true },
    pricing: {
      type: new Schema(
        {
          consultationBase: { type: Number, required: true, min: 0 },
          discount: { type: Number, required: true, min: 0 },
          consultationFee: { type: Number, required: true, min: 0 },
          homeVisitFee: { type: Number, required: true, min: 0 },
          feeSource: { type: String, enum: FEE_SOURCES, required: true },
          total: { type: Number, required: true, min: 0 },
        },
        { _id: false },
      ),
      required: true,
    },
    paymentStatus: { type: String, enum: HOME_VISIT_PAYMENT_STATUSES, default: 'unpaid' },
    verificationCode: { type: String },
    codeAttempts: { type: Number, default: 0 },
    codeVerifiedAt: { type: Date },
    codeOverride: {
      type: new Schema(
        {
          reason: { type: String, required: true },
          by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
    routeNote: { type: String, trim: true },
    confirmedAt: { type: Date },
    onTheWayAt: { type: Date },
    reachedAt: { type: Date },
    completedAt: { type: Date },
    miss: {
      type: new Schema(
        {
          by: { type: String, enum: MISSED_BY, required: true },
          reason: { type: String, required: true },
          at: { type: Date, required: true },
          validUntil: { type: String, required: true },
        },
        { _id: false },
      ),
    },
    missedFeeOwed: { type: Number, min: 0 },
    remindedAt: { type: Date },
    lastDayRemindedAt: { type: Date },
    cancellation: {
      type: new Schema(
        {
          by: { type: String, enum: ['patient', 'doctor', 'staff', 'system'], required: true },
          reason: { type: String, required: true },
          fee: { type: Number, required: true, min: 0 },
          feeReason: { type: String, enum: FEE_REASONS },
          refund: { type: Number, required: true, min: 0 },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
    rescheduleCount: { type: Number, default: 0 },
    homeCollectionBookingId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking' },
    events: [
      {
        _id: false,
        at: { type: Date, required: true },
        type: { type: String, required: true },
        by: { type: String, enum: ['patient', 'doctor', 'staff', 'system'], required: true },
        note: { type: String },
      },
    ],
  },
  { timestamps: true },
);

homeVisitSchema.index({ patientId: 1, startsAt: -1 });
homeVisitSchema.index({ doctorId: 1, date: 1 });
homeVisitSchema.index({ branchId: 1, date: 1 });
// The sweeps: holds that ran out, visits nobody recorded, missed ones to remind or expire.
homeVisitSchema.index({ status: 1, startsAt: 1 });

export const HomeVisitModel = model<HomeVisit>('HomeVisit', homeVisitSchema);

/** A PIN code where doctors visit homes, the branch that serves it, and its own fee (if any). */
export interface HomeVisitArea {
  pincode: string;
  area: string;
  branchId: Types.ObjectId;
  /** This area's home-visit fee; null: the hospital's default. A doctor's own fee comes first. */
  fee?: number | null;
  isActive: boolean;
}

/** Home visits by distance: everything within `km` of the branch (its map location) is served. */
export interface HomeVisitRadius {
  branchId: Types.ObjectId;
  km: number;
}

/** Home-visit rules, edited by admins. One document (key "home_visit"); missing fields are defaults. */
export interface HomeVisitSettings {
  _id: Types.ObjectId;
  key: 'home_visit';
  enabled?: boolean;
  defaultFee?: number;
  areas?: HomeVisitArea[];
  radii?: HomeVisitRadius[];
  visitMinutes?: number;
  travelBufferMinutes?: number;
  minNoticeHours?: number;
  maxDaysAhead?: number;
  freeCancellationHours?: number;
  lateCancellationFee?: number;
  missedVisitFee?: number;
  validityDays?: number;
  rescheduleCutoffHours?: number;
  maxReschedules?: number;
  autoMissAfterMinutes?: number;
  updatedAt: Date;
}

const settingsSchema = new Schema<HomeVisitSettings>(
  {
    key: { type: String, enum: ['home_visit'], required: true, unique: true },
    enabled: { type: Boolean },
    defaultFee: { type: Number, min: 0 },
    areas: {
      type: [
        new Schema<HomeVisitArea>(
          {
            pincode: { type: String, required: true },
            area: { type: String, required: true, trim: true },
            branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
            fee: { type: Number, min: 0, default: null },
            isActive: { type: Boolean, default: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    radii: {
      type: [
        new Schema<HomeVisitRadius>(
          {
            branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
            km: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    visitMinutes: { type: Number, min: 10 },
    travelBufferMinutes: { type: Number, min: 0 },
    minNoticeHours: { type: Number, min: 0 },
    maxDaysAhead: { type: Number, min: 1 },
    freeCancellationHours: { type: Number, min: 0 },
    lateCancellationFee: { type: Number, min: 0 },
    missedVisitFee: { type: Number, min: 0 },
    validityDays: { type: Number, min: 0 },
    rescheduleCutoffHours: { type: Number, min: 0 },
    maxReschedules: { type: Number, min: 0 },
    autoMissAfterMinutes: { type: Number, min: 15 },
  },
  { timestamps: true },
);

export const HomeVisitSettingsModel = model<HomeVisitSettings>('HomeVisitSettings', settingsSchema);
