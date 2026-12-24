import { Schema, model, type Types } from 'mongoose';

/**
 * What a payment is for. Each purpose registers a payable handler (see payables.ts).
 * `combined`: one bill for a doctor visit and lab tests booked together (see payment.bills.ts).
 */
export const PAYMENT_PURPOSES = [
  'appointment',
  'membership',
  'lab_order',
  'home_collection',
  'home_visit',
  'combined',
] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

/**
 * What a combined bill may hold: a doctor (at the hospital, by video or at home) with lab tests at
 * the hospital or collected at home.
 */
export const BILLABLE_PURPOSES = ['appointment', 'lab_order', 'home_collection', 'home_visit'] as const;
export type BillablePurpose = (typeof BILLABLE_PURPOSES)[number];

/** One item paid by a combined payment, with its share of the amount (whole rupees). */
export interface PaymentPart {
  purpose: BillablePurpose;
  referenceId: Types.ObjectId;
  amount: number;
}

/** `online` = Razorpay checkout (UPI / card / netbanking); the rest are recorded at the counter. */
export const PAYMENT_METHODS = ['online', 'cash', 'card', 'upi'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const COUNTER_METHODS = ['cash', 'card', 'upi'] as const;

/**
 * pending:    Razorpay order created, waiting for the patient to pay
 * paid:       money received
 * failed:     Razorpay reported a failed attempt
 * refund_due: money received but the item was already paid another way: all of it goes back (see `refunds`)
 */
export const PAYMENT_RECORD_STATUSES = ['pending', 'paid', 'failed', 'refund_due'] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

/**
 * processing: being sent back through the gateway
 * done:       the money is back with the patient
 * manual:     taken at the counter, so staff hand it back and then mark it
 * failed:     the gateway refused: staff retry it or pay it back another way
 */
export const REFUND_STATUSES = ['processing', 'done', 'manual', 'failed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

/** Money given back for (part of) an item this payment paid for, e.g. one cancelled test. */
export interface PaymentRefund {
  _id: Types.ObjectId;
  purpose: PaymentPurpose;
  referenceId: Types.ObjectId;
  /** Whole rupees. */
  amount: number;
  /** What was cancelled, for the patient and the invoice: "Consultation · Dr. …", "Lab test · CBC". */
  label: string;
  reason?: string;
  status: RefundStatus;
  gatewayRefundId?: string;
  failureReason?: string;
  /** Bank or cash voucher number, when staff gave the money back. */
  reference?: string;
  completedBy?: Types.ObjectId;
  createdAt: Date;
  /** When the gateway was last asked, so one that was cut short can be tried again. */
  triedAt: Date;
  processedAt?: Date;
}

export interface Payment {
  _id: Types.ObjectId;
  receiptNo: string;
  patientId: Types.ObjectId;
  purpose: PaymentPurpose;
  referenceId: Types.ObjectId;
  branchId?: Types.ObjectId;
  description: string;
  /** Whole rupees. */
  amount: number;
  /** For a combined payment: the items it pays for, so reports can split the money by kind. */
  parts?: PaymentPart[];
  /** The sum of `refunds`, whatever their status: never more than `amount`. */
  refundedAmount?: number;
  refunds?: PaymentRefund[];
  method: PaymentMethod;
  status: PaymentRecordStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  /** Admin who recorded a counter payment. */
  recordedBy?: Types.ObjectId;
  note?: string;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refundSchema = new Schema<PaymentRefund>({
  purpose: { type: String, enum: PAYMENT_PURPOSES, required: true },
  referenceId: { type: Schema.Types.ObjectId, required: true },
  amount: { type: Number, required: true, min: 1 },
  label: { type: String, required: true, trim: true },
  reason: { type: String, trim: true },
  status: { type: String, enum: REFUND_STATUSES, required: true },
  gatewayRefundId: { type: String },
  failureReason: { type: String },
  reference: { type: String, trim: true },
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, required: true },
  triedAt: { type: Date, required: true },
  processedAt: { type: Date },
});

const paymentSchema = new Schema<Payment>(
  {
    receiptNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: PAYMENT_PURPOSES, required: true },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
    parts: {
      type: [
        new Schema<PaymentPart>(
          {
            purpose: { type: String, enum: BILLABLE_PURPOSES, required: true },
            referenceId: { type: Schema.Types.ObjectId, required: true },
            amount: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    refundedAmount: { type: Number, min: 0 },
    refunds: { type: [refundSchema], default: undefined },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: PAYMENT_RECORD_STATUSES, required: true },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, trim: true },
    paidAt: { type: Date },
  },
  { timestamps: true },
);

// An item can be paid only once, whatever the channel: a second payment fails with E11000.
paymentSchema.index(
  { purpose: 1, referenceId: 1 },
  { unique: true, partialFilterExpression: { status: 'paid' }, name: 'one_paid_payment_per_item' },
);
paymentSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ status: 1, paidAt: -1 });
paymentSchema.index({ patientId: 1, createdAt: -1 });
paymentSchema.index({ 'parts.referenceId': 1 }, { sparse: true });
paymentSchema.index({ 'refunds.status': 1 }, { sparse: true });

export const PaymentModel = model<Payment>('Payment', paymentSchema);

/** One running invoice number per financial year (April to March). */
interface InvoiceCounter {
  _id: string;
  seq: number;
}
const invoiceCounterSchema = new Schema<InvoiceCounter>({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});
export const InvoiceCounterModel = model<InvoiceCounter>('InvoiceCounter', invoiceCounterSchema);

/**
 * A doctor visit and lab tests booked together and paid as one. Each item stays its own booking
 * (cancel, reschedule and reports work as usual); the bill only groups them for payment.
 */
export interface PaymentBill {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  parts: { purpose: BillablePurpose; referenceId: Types.ObjectId }[];
  createdAt: Date;
  updatedAt: Date;
}

const paymentBillSchema = new Schema<PaymentBill>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    parts: {
      type: [
        new Schema(
          {
            purpose: { type: String, enum: BILLABLE_PURPOSES, required: true },
            referenceId: { type: Schema.Types.ObjectId, required: true },
          },
          { _id: false },
        ),
      ],
      required: true,
    },
  },
  { timestamps: true },
);

export const PaymentBillModel = model<PaymentBill>('PaymentBill', paymentBillSchema);
