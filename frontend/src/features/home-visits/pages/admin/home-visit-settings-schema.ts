import { z } from 'zod';

import { pincodeText, titleText } from '@/lib/schemas';

/** A number typed in a box, kept as text while editing: an empty box is an error, never 0. */
const typed = (min: number, max: number, { whole = true } = {}) =>
  z
    .string()
    .trim()
    .superRefine((v, ctx) => {
      const n = Number(v);
      const message =
        v === ''
          ? 'Required'
          : !Number.isFinite(n)
            ? 'Enter a number'
            : whole && !Number.isInteger(n)
              ? 'Whole numbers only'
              : n < min
                ? `At least ${min}`
                : n > max
                  ? `At most ${max}`
                  : undefined;
      if (message) ctx.addIssue({ code: 'custom', message });
    })
    .transform(Number);

const MAX_AMOUNT = 10_000_000;
const amount = typed(0, MAX_AMOUNT);

const area = z.object({
  pincode: pincodeText,
  area: titleText(2, 80),
  branchId: z.string().min(1, 'Choose the branch'),
  /** "": the hospital's default fee. */
  fee: z.union(
    [
      z
        .string()
        .trim()
        .regex(/^$/)
        .transform(() => null),
      amount,
    ],
    'Whole rupees, or leave empty',
  ),
  isActive: z.boolean(),
});
const radius = z.object({
  branchId: z.string().min(1, 'Choose the branch'),
  km: typed(0, 100, { whole: false }),
});
export type AreaRow = z.input<typeof area>;
export type RadiusRow = z.input<typeof radius>;

/** Marks each row that repeats an earlier one. */
const once =
  <T>(keyOf: (row: T) => string, field: string, message: string) =>
  (rows: T[], ctx: z.RefinementCtx) =>
    rows.forEach((row, i) => {
      if (rows.findIndex((r) => keyOf(r) === keyOf(row)) < i)
        ctx.addIssue({ code: 'custom', path: [i, field], message });
    });

/** The home-visit settings form's rules: the same limits as the API's `updateHomeVisitSettingsSchema`. */
export const homeVisitSettingsSchema = z.object({
  numbers: z.object({
    defaultFee: amount,
    lateCancellationFee: amount,
    missedVisitFee: amount,
    freeCancellationHours: typed(0, 72, { whole: false }),
    visitMinutes: typed(10, 180),
    travelBufferMinutes: typed(0, 180),
    minNoticeHours: typed(0, 72, { whole: false }),
    maxDaysAhead: typed(1, 60),
    validityDays: typed(0, 30),
    rescheduleCutoffHours: typed(0, 72, { whole: false }),
    maxReschedules: typed(0, 10),
    autoMissAfterMinutes: typed(15, 1440),
  }),
  areas: z
    .array(area)
    .max(2000)
    .superRefine(once((a) => `${a.pincode}:${a.branchId}`, 'pincode', 'Already listed for this branch')),
  radii: z
    .array(radius)
    .max(50)
    .superRefine(once((r) => r.branchId, 'branchId', 'This branch already has a radius')),
});
