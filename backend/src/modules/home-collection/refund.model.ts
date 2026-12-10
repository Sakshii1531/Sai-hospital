import { Schema, model, type Types } from 'mongoose';

/** pending: waiting for the gateway or for staff to hand money back; failed: can be retried. */
export const REFUND_STATUSES = ['pending', 'processed', 'failed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const REFUND_PROVIDERS = ['razorpay', 'mock', 'manual'] as const;
export type RefundProvider = (typeof REFUND_PROVIDERS)[number];

export interface Refund {
  _id: Types.ObjectId;
  refundNo: string;
  bookingId: Types.ObjectId;
  patientId: Types.ObjectId;
  paymentId?: Types.ObjectId;
  /** Whole rupees. */
  amount: number;
  reason: string;
  status: RefundStatus;
  provider: RefundProvider;
  gatewayRefundId?: string;
  /** Staff's note for a manual refund (cheque no., UPI reference...). */
  reference?: string;
  failureReason?: string;
  attempts: number;
  requestedBy?: Types.ObjectId;
  processedBy?: Types.ObjectId;
  processedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refundSchema = new Schema<Refund>(
  {
    refundNo: { type: String, required: true, unique: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: REFUND_STATUSES, default: 'pending', index: true },
    provider: { type: String, enum: REFUND_PROVIDERS, required: true },
    gatewayRefundId: { type: String },
    reference: { type: String, trim: true },
    failureReason: { type: String },
    attempts: { type: Number, default: 0 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: { type: Date },
  },
  { timestamps: true },
);

export const RefundModel = model<Refund>('HomeCollectionRefund', refundSchema);
