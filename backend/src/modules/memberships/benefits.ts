import { z } from 'zod';

/**
 * The fixed catalogue of membership benefits. Admins pick from this list (no free text), so
 * every benefit a plan offers is one the system understands.
 *
 * kind:
 *   discount: percent or flat rupees off a bill (needs `type` and `value`)
 *   count:    a number of free uses per membership (needs `value`)
 *   flag:     on/off (no value)
 */
export const BENEFIT_KINDS = {
  consultation_discount: 'discount', // applied automatically to appointment fees
  diagnostics_discount: 'discount', // applied automatically to lab orders
  hospitalisation_discount: 'discount', // shown to staff for IPD billing
  pharmacy_discount: 'discount', // shown to staff for pharmacy billing
  free_consultations: 'count', // used automatically when booking
  free_health_checkups: 'count', // redeemed by the front desk
  priority_appointments: 'flag', // appointments marked priority, served first
  emergency_support: 'flag', // emergency consultation / ambulance
} as const;

export type BenefitKey = keyof typeof BENEFIT_KINDS;
export const BENEFIT_KEYS = Object.keys(BENEFIT_KINDS) as [BenefitKey, ...BenefitKey[]];

export const DISCOUNT_TYPES = ['percent', 'flat'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export interface PlanBenefit {
  key: BenefitKey;
  /** Discount benefits only. */
  type?: DiscountType;
  /** Discount: percent (1–100) or rupees. Count: number of free uses. Flag: unset. */
  value?: number;
}

/** Largest flat discount, in rupees. */
const MAX_FLAT = 1_000_000;
const MAX_COUNT = 100;

export const PlanBenefitSchema = z.object({
  key: z.enum(BENEFIT_KEYS),
  type: z.enum(DISCOUNT_TYPES).optional(),
  value: z.number().int().optional(),
});

const benefitInputSchema = PlanBenefitSchema.extend({
  value: z.number().int().min(1).max(MAX_FLAT).optional(),
}).superRefine((b, ctx) => {
  const kind = BENEFIT_KINDS[b.key];
  const issue = (message: string, path: 'type' | 'value') =>
    ctx.addIssue({ code: 'custom', message, path: [path] });
  if (kind === 'discount') {
    if (!b.type) issue('Choose percent or flat amount', 'type');
    if (b.value === undefined) issue('Enter the discount', 'value');
    else if (b.type === 'percent' && b.value > 100) issue('A percentage cannot exceed 100', 'value');
  } else if (kind === 'count') {
    if (b.type) issue('Not a discount', 'type');
    if (b.value === undefined) issue('Enter how many', 'value');
    else if (b.value > MAX_COUNT) issue(`At most ${MAX_COUNT}`, 'value');
  } else {
    if (b.type) issue('Not a discount', 'type');
    if (b.value !== undefined) issue('This benefit takes no value', 'value');
  }
});

export const benefitsInputSchema = z
  .array(benefitInputSchema)
  .min(1, 'Choose at least one benefit')
  .max(BENEFIT_KEYS.length)
  .refine((list) => new Set(list.map((b) => b.key)).size === list.length, 'Each benefit can be added once');

/** Canonical order (catalogue order) and only the fields each kind uses. */
export function normalizeBenefits(list: PlanBenefit[]): PlanBenefit[] {
  return BENEFIT_KEYS.flatMap((key) => {
    const b = list.find((x) => x.key === key);
    if (!b) return [];
    const kind = BENEFIT_KINDS[key];
    if (kind === 'discount') return [{ key, type: b.type, value: b.value }];
    if (kind === 'count') return [{ key, value: b.value }];
    return [{ key }];
  });
}

export const findBenefit = (list: PlanBenefit[] | undefined, key: BenefitKey) =>
  list?.find((b) => b.key === key);

export const hasBenefit = (list: PlanBenefit[] | undefined, key: BenefitKey) =>
  Boolean(findBenefit(list, key));

export const benefitCount = (list: PlanBenefit[] | undefined, key: BenefitKey) =>
  findBenefit(list, key)?.value ?? 0;

/** Rupees off `amount` for a discount benefit: never more than the amount itself. */
export function discountFor(amount: number, benefit: PlanBenefit | undefined) {
  if (!benefit?.type || !benefit.value || amount <= 0) return 0;
  const off = benefit.type === 'percent' ? Math.round((amount * benefit.value) / 100) : benefit.value;
  return Math.min(amount, off);
}
