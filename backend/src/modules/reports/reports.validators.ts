import { z } from 'zod';

import { dateOnlySchema, dateRangeIssue, isDateRange, objectIdSchema } from '../../core/http/schemas.js';

/** Longest range a report or export covers. */
export const MAX_REPORT_DAYS = 366;

const daySpan = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

export const reportQuerySchema = z
  .object({
    /** Hospital dates, inclusive. Default: the last 30 days up to today. */
    from: dateOnlySchema.optional(),
    to: dateOnlySchema.optional(),
    branchId: objectIdSchema.optional(),
  })
  .refine(isDateRange, dateRangeIssue)
  .refine((q) => !q.from || !q.to || daySpan(q.from, q.to) <= MAX_REPORT_DAYS, {
    path: ['from'],
    message: `Pick at most ${MAX_REPORT_DAYS} days`,
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export const EXPORT_DATASETS = ['appointments', 'payments', 'lab_orders', 'patients', 'memberships'] as const;
export type ExportDataset = (typeof EXPORT_DATASETS)[number];
export const exportParamsSchema = z.object({ dataset: z.enum(EXPORT_DATASETS) });

const count = z.number().int();
/** One count per key; every key present (0 when none). */
const byKey = <K extends string>(keys: readonly K[]) =>
  z.object(Object.fromEntries(keys.map((k) => [k, count])) as Record<K, typeof count>);

export const ReportSummarySchema = z.object({
  from: z.string(),
  to: z.string(),
  /** Money received (paid payments, by payment date). */
  revenue: z.object({
    total: count,
    /** Given back in the range, and what is left of `total` after it (can be below zero). */
    refunded: count,
    net: z.number().int(),
    count,
    byPurpose: byKey(['appointment', 'home_visit', 'lab_order', 'home_collection', 'membership']),
    byMethod: byKey(['online', 'cash', 'card', 'upi']),
  }),
  /** Doctor visits by appointment date. `total` leaves out cancelled visits. */
  visits: z.object({
    total: count,
    byStatus: byKey(['booked', 'checked_in', 'completed', 'cancelled', 'no_show']),
  }),
  /** Patient accounts created in the range (all branches). */
  newPatients: count,
  /** Lab orders by visit date. `total` leaves out cancelled orders. */
  labOrders: z.object({ total: count, billed: count }),
  /** One row per day of the range, zeros included. */
  daily: z.array(z.object({ date: z.string(), revenue: count, visits: count })),
  byDepartment: z.array(z.object({ id: z.string(), name: z.string(), visits: count, completed: count })),
  topDoctors: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      department: z.string(),
      visits: count,
      completed: count,
      noShow: count,
      /** Consultation fees paid for these visits. */
      feesCollected: count,
    }),
  ),
  topTests: z.array(z.object({ name: z.string(), orders: count, amount: count })),
});
export type ReportSummaryDto = z.infer<typeof ReportSummarySchema>;
