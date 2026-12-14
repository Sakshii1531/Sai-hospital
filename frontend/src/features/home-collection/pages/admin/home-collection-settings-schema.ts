import { z } from 'zod';

import { dateText, numberField, pincodeText, requiredNumber, timeText, titleText } from '@/lib/schemas';

/** Hours and percentages may have decimals (e.g. 2.5 hours, 12.5%). */
const decimal = (min: number, max: number) => numberField().min(min).max(max);

/** Marks each row whose key was already used by an earlier one. */
const unique =
  <T>(field: keyof T & string, message: string) =>
  (rows: T[], ctx: z.RefinementCtx) =>
    rows.forEach((row, i) => {
      if (row[field] && rows.findIndex((r) => r[field] === row[field]) < i)
        ctx.addIssue({ code: 'custom', path: [i, field], message });
    });

const area = z.object({
  pincode: pincodeText,
  area: titleText(2, 80),
  city: titleText(2, 60),
  branchId: z.string().min(1, 'Choose the branch'),
  extraCharge: requiredNumber(0, 5000),
});

/** The settings form's rules: the same limits as the API's `updateSettingsSchema`. */
export const homeCollectionSettingsSchema = z.object({
  areas: z.array(area).max(2000).superRefine(unique<z.infer<typeof area>>('pincode', 'Already listed')),
  collectionCharge: requiredNumber(0, 10_000),
  freeCollectionAbove: requiredNumber(0, 10_000_000),
  taxPercent: decimal(0, 28),
  slots: z
    .array(
      z
        .object({ start: timeText, end: timeText })
        .refine((s) => s.start < s.end, { path: ['end'], message: 'End must be after start' }),
    )
    .min(1, 'Add at least one time window')
    .max(24, 'At most 24 time windows'),
  slotCapacity: requiredNumber(1, 500),
  maxDaysAhead: requiredNumber(1, 90),
  minLeadMinutes: requiredNumber(0, 2880),
  holidays: z
    .array(z.object({ date: dateText, reason: z.string().trim().max(120) }))
    .max(366)
    .superRefine(unique<{ date: string; reason: string }>('date', 'This day is already listed')),
  paymentHoldMinutes: requiredNumber(5, 120),
  freeCancellationHours: decimal(0, 168),
  lateCancellationFeePercent: decimal(0, 100),
  rescheduleCutoffHours: decimal(0, 168),
  maxReschedules: requiredNumber(0, 10),
  templates: z.array(
    z.object({ title: z.string().trim().min(3).max(120), body: z.string().trim().min(3).max(600) }),
  ),
});
