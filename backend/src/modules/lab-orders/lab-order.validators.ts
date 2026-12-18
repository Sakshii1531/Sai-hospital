import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema } from '../../core/http/schemas.js';
import { ForMemberSchema } from '../family/index.js';
import { IntakeSchema } from '../intake/index.js';
import { bookingFormFields } from '../appointments/index.js';
import { COLLECTION_WINDOWS, LAB_ORDER_STATUSES, LAB_PAYMENT_STATUSES } from './lab-order.model.js';

export const LabReportSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  uploadedAt: z.string(),
});

export const LabOrderSchema = z.object({
  id: z.string(),
  orderNo: z.string(),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  /** Who the tests are for, when it's one of the patient's family members. */
  forMember: ForMemberSchema.optional(),
  /** The patient's details as typed on the booking form. */
  intake: IntakeSchema.optional(),
  branch: nameRefSchema,
  items: z.array(
    z.object({
      testId: z.string(),
      name: z.string(),
      code: z.string(),
      category: z.string(),
      price: z.number(),
      sampleType: z.string().optional(),
      fastingHours: z.number().optional(),
      /** A package: the tests it is made of, for the lab. */
      includes: z
        .array(z.object({ name: z.string(), code: z.string(), sampleType: z.string().optional() }))
        .optional(),
      /** Hours from sample to report. */
      turnaroundHours: z.number().optional(),
      /** When the report should be ready: once the sample is taken, until it is. */
      reportExpectedAt: z.string().optional(),
      /** Cancelled on its own: no longer part of the totals. */
      cancelledAt: z.string().optional(),
      refundAmount: z.number().int().optional(),
    }),
  ),
  subtotal: z.number().int(),
  discount: z.number().int(),
  total: z.number().int(),
  date: z.string(),
  /** When in the day the patient comes: the morning fasting window, or any time in lab hours. */
  collectionWindow: z.enum(COLLECTION_WINDOWS),
  /** Still to be collected: the last day the patient can come (the date plus the lab validity days). */
  validUntil: z.string().optional(),
  /** expired: when it was let go, the patient having never come. */
  expiredAt: z.string().optional(),
  /** expired: the amount refunded by the hospital's expiry rule. */
  expiryRefund: z.number().int().optional(),
  status: z.enum(LAB_ORDER_STATUSES),
  /** pending_payment only: until when the order waits for its online payment. */
  holdExpiresAt: z.string().optional(),
  paymentStatus: z.enum(LAB_PAYMENT_STATUSES),
  /** Patients only see reports once the order is paid. */
  reports: z.array(LabReportSchema),
  reportsLocked: z.boolean(),
  notes: z.string().optional(),
  cancelReason: z.string().optional(),
  /** Booked together with a doctor visit: see GET /bookings/{id}. */
  combinedBookingId: z.string().optional(),
  /** Moved here from a missed home collection, whose payment covers the tests. */
  fromHomeCollection: z.object({ id: z.string(), bookingNo: z.string() }).optional(),
  /** Checked in at the front desk: their number in the sample queue of that day. */
  checkedInAt: z.string().optional(),
  ticketNo: z.number().int().optional(),
  ticketDate: z.string().optional(),
  sampleCollectedAt: z.string().optional(),
  reportReadyAt: z.string().optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
});
export type LabOrderDto = z.infer<typeof LabOrderSchema>;

export const createLabOrderSchema = z.object({
  ...bookingFormFields,
  branchId: objectIdSchema,
  testIds: z
    .array(objectIdSchema)
    .min(1, 'Choose at least one test')
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length, 'Each test can be ordered once'),
  date: dateOnlySchema,
  /** Defaults to the morning fasting window when a test needs fasting, otherwise any time. */
  collectionWindow: z.enum(COLLECTION_WINDOWS).optional(),
  notes: z.string().trim().max(500).optional(),
  /** Admins ordering at the front desk pass the patient. */
  patientId: objectIdSchema.optional(),
  /** Order for one of the patient's family members instead of the account holder. */
  familyMemberId: objectIdSchema.optional(),
});
export type CreateLabOrderInput = z.infer<typeof createLabOrderSchema>;

export const listLabOrdersQuerySchema = paginationQuerySchema.extend({
  branchId: objectIdSchema.optional(),
  patientId: objectIdSchema.optional(),
  date: dateOnlySchema.optional(),
  status: z.enum(LAB_ORDER_STATUSES).optional(),
  paymentStatus: z.enum(LAB_PAYMENT_STATUSES).optional(),
  search: z.string().trim().min(1).max(50).optional(),
});
export type ListLabOrdersQuery = z.infer<typeof listLabOrdersQuerySchema>;

export const myLabOrdersQuerySchema = paginationQuerySchema;
export type MyLabOrdersQuery = z.infer<typeof myLabOrdersQuerySchema>;

export const updateLabOrderStatusSchema = z.object({
  status: z.enum(['sample_collected', 'processing', 'report_ready', 'cancelled']),
  reason: z.string().trim().max(300).optional(),
});
export type UpdateLabOrderStatusInput = z.infer<typeof updateLabOrderStatusSchema>;

export const cancelLabOrderSchema = z.object({ reason: z.string().trim().max(300).optional() }).default({}); // the body is optional
export type CancelLabOrderInput = z.infer<typeof cancelLabOrderSchema>;

export const testParamsSchema = z.object({ id: objectIdSchema, testId: objectIdSchema });
export type TestParams = z.infer<typeof testParamsSchema>;

export const reportParamsSchema = z.object({ id: objectIdSchema, reportId: objectIdSchema });
export type ReportParams = z.infer<typeof reportParamsSchema>;

export const ReportLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });
