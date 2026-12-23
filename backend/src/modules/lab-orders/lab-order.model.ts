import { Schema, model, type Types } from 'mongoose';

import { includedTestSchema, type IncludedTest } from '../diagnostics/index.js';
import { forPersonSchema, type ForPerson } from '../family/index.js';
import { intakeSubSchema, type Intake } from '../intake/index.js';

/**
 * pending_payment: booked in the app with something to pay, waiting for the online payment
 * (until holdExpiresAt). It is ordered once paid; if the payment never comes it is cancelled.
 * expired: the patient never came for the sample, not even within the validity days after the
 * chosen date (validUntil). Final, like cancelled; what was paid is kept, apart from the share the
 * admin set to refund on expiry (expiryRefund).
 */
export const LAB_ORDER_STATUSES = [
  'pending_payment',
  'ordered',
  'sample_collected',
  'processing',
  'report_ready',
  'cancelled',
  'expired',
] as const;

/**
 * When in the day the patient comes to the lab: early in the morning, still fasting (tests that
 * need it), or any time the lab is open. The hours come from the settings.
 */
export const COLLECTION_WINDOWS = ['fasting_morning', 'anytime'] as const;
export type CollectionWindow = (typeof COLLECTION_WINDOWS)[number];
export type LabOrderStatus = (typeof LAB_ORDER_STATUSES)[number];

/** Why an app order was cancelled when its wait for the payment ran out (a late payment may revive it). */
export const LAB_HOLD_EXPIRED_REASON = 'Payment not completed in time';

export const LAB_PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'] as const;
export type LabPaymentStatus = (typeof LAB_PAYMENT_STATUSES)[number];

/** Test details are copied at order time, so catalogue price changes don't alter past orders. */
export interface LabOrderItem {
  testId: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  price: number;
  /** Copied too, for the report's expected time and the lab's queue. Missing on older orders. */
  turnaroundHours?: number;
  fastingHours?: number;
  sampleType?: string;
  /** A package: the tests it is made of, as they were when it was ordered. */
  includes?: IncludedTest[];
  /** Taken off the order on its own; the other tests go ahead. */
  cancelledAt?: Date;
  /** What was given back for it, when the order was already paid. */
  refundAmount?: number;
}

export interface LabReport {
  _id: Types.ObjectId;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  provider: 'cloudinary' | 'local';
  uploadedBy: Types.ObjectId;
  uploadedAt: Date;
}

export interface LabOrder {
  _id: Types.ObjectId;
  orderNo: string;
  patientId: Types.ObjectId;
  /** Set when the tests are for one of the patient's family members. */
  forPerson?: ForPerson;
  /** The details typed on the booking form. */
  intake?: Intake;
  branchId: Types.ObjectId;
  /** Booked together with a doctor visit (see the bookings module). */
  combinedBookingId?: Types.ObjectId;
  /** A home collection the patient missed, moved to a visit to this lab (its tests already paid there). */
  fromHomeCollection?: { id: Types.ObjectId; bookingNo: string };
  /** subtotal, discount and total are of the tests not cancelled. */
  items: LabOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  membershipId?: Types.ObjectId;
  /** Day the patient plans to visit for sample collection / scan (hospital date). */
  date: string;
  /** When in that day. Missing on older orders: any time. */
  collectionWindow?: CollectionWindow;
  /** Last day the patient can still come for the sample (date + the lab validity days then). */
  validUntil?: string;
  expiredAt?: Date;
  /** expired: what was given back for it, by the hospital's rule (0 or missing: nothing). */
  expiryRefund?: number;
  /** Paid and not used yet: when the patient was reminded (once each). */
  reminders?: { missedAt?: Date; lastDayAt?: Date };
  status: LabOrderStatus;
  /** pending_payment only: when the order is let go if the payment hasn't come in. */
  holdExpiresAt?: Date;
  paymentStatus: LabPaymentStatus;
  reports: LabReport[];
  notes?: string;
  cancelReason?: string;
  /**
   * The patient is at the lab: checked in at the front desk, with a number in that day's sample
   * queue. The order stays "ordered" until the sample is taken.
   */
  checkedInAt?: Date;
  ticketNo?: number;
  ticketDate?: string;
  sampleCollectedAt?: Date;
  reportReadyAt?: Date;
  bookedBy: 'patient' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<LabOrderItem>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'DiagnosticTest', required: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    category: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    turnaroundHours: { type: Number, min: 0 },
    fastingHours: { type: Number, min: 0 },
    sampleType: { type: String },
    includes: { type: [includedTestSchema], default: undefined },
    cancelledAt: { type: Date },
    refundAmount: { type: Number, min: 0 },
  },
  { _id: false },
);

const reportSchema = new Schema<LabReport>({
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  storageKey: { type: String, required: true },
  provider: { type: String, enum: ['cloudinary', 'local'], required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: () => new Date() },
});

const labOrderSchema = new Schema<LabOrder>(
  {
    orderNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    intake: { type: intakeSubSchema },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    combinedBookingId: { type: Schema.Types.ObjectId, ref: 'CombinedBooking' },
    items: { type: [itemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership' },
    date: { type: String, required: true },
    status: { type: String, enum: LAB_ORDER_STATUSES, default: 'ordered' },
    holdExpiresAt: { type: Date },
    paymentStatus: { type: String, enum: LAB_PAYMENT_STATUSES, default: 'unpaid' },
    reports: { type: [reportSchema], default: [] },
    notes: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    checkedInAt: { type: Date },
    ticketNo: { type: Number },
    ticketDate: { type: String },
    sampleCollectedAt: { type: Date },
    reportReadyAt: { type: Date },
    collectionWindow: { type: String, enum: COLLECTION_WINDOWS },
    fromHomeCollection: {
      type: new Schema(
        { id: { type: Schema.Types.ObjectId, required: true }, bookingNo: String },
        { _id: false },
      ),
      default: undefined,
    },
    validUntil: { type: String },
    expiredAt: { type: Date },
    expiryRefund: { type: Number, min: 0 },
    reminders: {
      type: new Schema({ missedAt: Date, lastDayAt: Date }, { _id: false }),
      default: undefined,
    },
    bookedBy: { type: String, enum: ['patient', 'admin'], required: true },
  },
  { timestamps: true },
);

labOrderSchema.index({ patientId: 1, createdAt: -1 });
labOrderSchema.index({ branchId: 1, date: 1, status: 1 });
labOrderSchema.index({ status: 1, createdAt: -1 });
labOrderSchema.index({ branchId: 1, ticketDate: 1 }, { sparse: true });

/** The last number given in a branch's sample queue on a day ("<branch>:<date>"). */
interface LabTicketCounter {
  _id: string;
  seq: number;
}
export const LabTicketCounterModel = model<LabTicketCounter>(
  'LabTicketCounter',
  new Schema<LabTicketCounter>({ _id: { type: String }, seq: { type: Number, default: 0 } }),
);

export const LabOrderModel = model<LabOrder>('LabOrder', labOrderSchema);
