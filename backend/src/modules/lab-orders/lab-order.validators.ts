import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema } from '../../core/http/schemas.js';
import { ForMemberSchema } from '../family/index.js';
import { LAB_ORDER_STATUSES, LAB_PAYMENT_STATUSES } from './lab-order.model.js';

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
  branch: nameRefSchema,
  items: z.array(
    z.object({
      testId: z.string(),
      name: z.string(),
      code: z.string(),
      category: z.string(),
      price: z.number(),
    }),
  ),
  subtotal: z.number().int(),
  discount: z.number().int(),
  total: z.number().int(),
  date: z.string(),
  status: z.enum(LAB_ORDER_STATUSES),
  paymentStatus: z.enum(LAB_PAYMENT_STATUSES),
  /** Patients only see reports once the order is paid. */
  reports: z.array(LabReportSchema),
  reportsLocked: z.boolean(),
  notes: z.string().optional(),
  cancelReason: z.string().optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
});
export type LabOrderDto = z.infer<typeof LabOrderSchema>;

export const createLabOrderSchema = z.object({
  branchId: objectIdSchema,
  testIds: z
    .array(objectIdSchema)
    .min(1, 'Choose at least one test')
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length, 'Each test can be ordered once'),
  date: dateOnlySchema,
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

export const reportParamsSchema = z.object({ id: objectIdSchema, reportId: objectIdSchema });
export type ReportParams = z.infer<typeof reportParamsSchema>;

export const ReportLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });
