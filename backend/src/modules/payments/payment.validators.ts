import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  dateOnlySchema,
  dateRangeIssue,
  isDateRange,
  nameRefSchema,
  objectIdSchema,
} from '../../core/http/schemas.js';
import {
  BILLABLE_PURPOSES,
  COUNTER_METHODS,
  PAYMENT_METHODS,
  PAYMENT_PURPOSES,
  PAYMENT_RECORD_STATUSES,
  REFUND_STATUSES,
} from './payment.model.js';

export const PaymentRefundSchema = z.object({
  id: z.string(),
  purpose: z.enum(PAYMENT_PURPOSES),
  referenceId: z.string(),
  amount: z.number().int(),
  /** What was cancelled. */
  label: z.string(),
  reason: z.string().optional(),
  /** done: back with the patient · processing / failed: online · manual: staff hand it back at the hospital. */
  status: z.enum(REFUND_STATUSES),
  gatewayRefundId: z.string().optional(),
  failureReason: z.string().optional(),
  reference: z.string().optional(),
  createdAt: z.string(),
  processedAt: z.string().optional(),
});
export type PaymentRefundDto = z.infer<typeof PaymentRefundSchema>;

export const PaymentSchema = z.object({
  id: z.string(),
  receiptNo: z.string(),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  purpose: z.enum(PAYMENT_PURPOSES),
  referenceId: z.string(),
  branch: nameRefSchema.optional(),
  description: z.string(),
  amount: z.number().int(),
  /** For a combined payment: the doctor visit and lab order it pays for, with each one's share. */
  parts: z
    .array(
      z.object({ purpose: z.enum(BILLABLE_PURPOSES), referenceId: z.string(), amount: z.number().int() }),
    )
    .optional(),
  /** Given back (or on its way back) for items cancelled after they were paid. */
  refundedAmount: z.number().int().optional(),
  refunds: z.array(PaymentRefundSchema).optional(),
  method: z.enum(PAYMENT_METHODS),
  status: z.enum(PAYMENT_RECORD_STATUSES),
  razorpayPaymentId: z.string().optional(),
  recordedBy: nameRefSchema.optional(),
  note: z.string().optional(),
  paidAt: z.string().optional(),
  createdAt: z.string(),
});
export type PaymentDto = z.infer<typeof PaymentSchema>;

/** razorpay: real checkout; mock: the built-in test gateway (development / demos only). */
export const PAYMENT_GATEWAYS = ['razorpay', 'mock'] as const;
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];

export const PaymentConfigSchema = z.object({
  onlineEnabled: z.boolean(),
  gateway: z.enum(PAYMENT_GATEWAYS).nullable(),
  razorpayKeyId: z.string().nullable(),
});

const itemSchema = z.object({ purpose: z.enum(PAYMENT_PURPOSES), referenceId: objectIdSchema });

export const checkoutSchema = itemSchema;
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** What the browser needs to open Razorpay Checkout. */
export const CheckoutSchema = z.object({
  paymentId: z.string(),
  /** mock: send the patient to the test gateway page instead of opening Razorpay. */
  gateway: z.enum(PAYMENT_GATEWAYS),
  razorpayKeyId: z.string(),
  razorpayOrderId: z.string(),
  amountPaise: z.number().int(),
  currency: z.literal('INR'),
  description: z.string(),
  /** For the checkout form; the mobile as "+919876543210" when the patient has one. */
  prefill: z.object({ name: z.string(), email: z.string().optional(), contact: z.string().optional() }),
});
export type CheckoutDto = z.infer<typeof CheckoutSchema>;

export const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().min(1).max(100),
  razorpayPaymentId: z.string().min(1).max(100),
  razorpaySignature: z.string().regex(/^[a-f\d]{64}$/i, 'Invalid signature'),
});
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

export const mockCompleteSchema = z.object({ outcome: z.enum(['success', 'failure']) });
export type MockCompleteInput = z.infer<typeof mockCompleteSchema>;

export const paymentIdParamsSchema = z.object({ id: objectIdSchema });

export const refundParamsSchema = z.object({ id: objectIdSchema, refundId: objectIdSchema });
export type RefundParams = z.infer<typeof refundParamsSchema>;

export const completeRefundSchema = z
  .object({ /** Cash voucher or bank reference. */ reference: z.string().trim().max(120).optional() })
  .default({});
export type CompleteRefundInput = z.infer<typeof completeRefundSchema>;

export const itemInvoiceQuerySchema = itemSchema;
export type ItemInvoiceQuery = z.infer<typeof itemInvoiceQuerySchema>;

export const payableQuerySchema = itemSchema;
export type PayableQuery = z.infer<typeof payableQuerySchema>;

const payableFields = {
  referenceId: z.string(),
  description: z.string(),
  amount: z.number().int(),
  payable: z.boolean(),
  /** Why it can't be paid (already paid, cancelled...), when `payable` is false. */
  reason: z.string().optional(),
};

/** An item the patient may pay for, as the payment screen shows it. */
export const PayableSchema = z.object({
  purpose: z.enum(PAYMENT_PURPOSES),
  ...payableFields,
  /** The bill's lines (tests, consultation, discounts), when they add up to the amount. */
  lines: z
    .array(z.object({ description: z.string(), detail: z.string().optional(), amount: z.number().int() }))
    .optional(),
  /** For a combined bill: each item, so ones still unpaid can be paid on their own. */
  parts: z.array(z.object({ purpose: z.enum(BILLABLE_PURPOSES), ...payableFields })).optional(),
  /** Only payable online (video consultations, app bookings waiting for their payment): not at the counter. */
  onlineOnly: z.boolean().optional(),
  /** An app booking waiting for this payment is held until then (ISO time), and let go after. */
  holdUntil: z.string().optional(),
  /** A video consultation: the app lists it under Video consultations. */
  video: z.boolean().optional(),
  /** Let go (all of it, or a part of a combined bill) because it wasn't paid in time: book again. */
  released: z.boolean().optional(),
});
export type PayableDto = z.infer<typeof PayableSchema>;

/** A doctor visit and lab tests booked together, to pay with one payment. */
export const createBillSchema = z.object({
  items: z
    .array(z.object({ purpose: z.enum(BILLABLE_PURPOSES), referenceId: objectIdSchema }))
    .min(2, 'A combined bill needs at least two items')
    .max(4)
    .refine(
      (items) => new Set(items.map((i) => i.referenceId)).size === items.length,
      'Each item can be billed once',
    ),
});
export type CreateBillInput = z.infer<typeof createBillSchema>;

export const BillSchema = z.object({
  /** Pay it as purpose "combined" with this id as the reference. */
  id: z.string(),
  items: z.array(
    z.object({
      purpose: z.enum(BILLABLE_PURPOSES),
      referenceId: z.string(),
      description: z.string(),
      amount: z.number().int(),
    }),
  ),
  total: z.number().int(),
});
export type BillDto = z.infer<typeof BillSchema>;

export const counterPaymentSchema = itemSchema.extend({
  method: z.enum(COUNTER_METHODS),
  note: z.string().trim().max(300).optional(),
});
export type CounterPaymentInput = z.infer<typeof counterPaymentSchema>;

const dateRange = {
  /** Hospital-time dates, inclusive. */
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
};

export const listPaymentsQuerySchema = paginationQuerySchema
  .extend({
    patientId: objectIdSchema.optional(),
    branchId: objectIdSchema.optional(),
    purpose: z.enum(PAYMENT_PURPOSES).optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    status: z.enum(PAYMENT_RECORD_STATUSES).optional(),
    /** open: payments with a refund staff still have to see to (give back, or retry). */
    refunds: z.enum(['open']).optional(),
    search: z.string().trim().min(1).max(50).optional(),
    ...dateRange,
  })
  .refine(isDateRange, dateRangeIssue);
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;

export const myPaymentsQuerySchema = paginationQuerySchema.extend({
  /** Only the payments for one booking (a lab order, a visit...), including bills it was part of. */
  referenceId: objectIdSchema.optional(),
});
export type MyPaymentsQuery = z.infer<typeof myPaymentsQuerySchema>;

export const revenueQuerySchema = z
  .object({ branchId: objectIdSchema.optional(), ...dateRange })
  .refine(isDateRange, dateRangeIssue);
export type RevenueQuery = z.infer<typeof revenueQuerySchema>;

export const RevenueSchema = z.object({
  /** Received, before refunds. */
  total: z.number().int(),
  /** Given back in the same period, whenever it was paid. */
  refunded: z.number().int(),
  /** What is left: total - refunded. Below zero when more went back than came in. */
  net: z.number().int(),
  count: z.number().int(),
  byMethod: z.record(z.enum(PAYMENT_METHODS), z.number().int()),
  byPurpose: z.record(z.enum(PAYMENT_PURPOSES), z.number().int()),
});
export type RevenueDto = z.infer<typeof RevenueSchema>;
