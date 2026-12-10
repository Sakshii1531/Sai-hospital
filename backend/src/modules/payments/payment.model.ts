import { Schema, model, type Types } from 'mongoose';

/** What a payment is for. Each purpose registers a payable handler (see payables.ts). */
export const PAYMENT_PURPOSES = ['appointment', 'membership', 'lab_order', 'home_collection'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

/** `online` = Razorpay checkout (UPI / card / netbanking); the rest are recorded at the counter. */
export const PAYMENT_METHODS = ['online', 'cash', 'card', 'upi'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const COUNTER_METHODS = ['cash', 'card', 'upi'] as const;

/**
 * pending:    Razorpay order created, waiting for the patient to pay
 * paid:       money received
 * failed:     Razorpay reported a failed attempt
 * refund_due: money received but the item was already paid another way: refund it from Razorpay
 */
export const PAYMENT_RECORD_STATUSES = ['pending', 'paid', 'failed', 'refund_due'] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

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

const paymentSchema = new Schema<Payment>(
  {
    receiptNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    purpose: { type: String, enum: PAYMENT_PURPOSES, required: true },
    referenceId: { type: Schema.Types.ObjectId, required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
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

export const PaymentModel = model<Payment>('Payment', paymentSchema);

/** One running invoice number per financial year (April to March). */
interface InvoiceCounter {
  _id: string;
  seq: number;
}
const invoiceCounterSchema = new Schema<InvoiceCounter>({ _id: { type: String }, seq: { type: Number, default: 0 } });
export const InvoiceCounterModel = model<InvoiceCounter>('InvoiceCounter', invoiceCounterSchema);
