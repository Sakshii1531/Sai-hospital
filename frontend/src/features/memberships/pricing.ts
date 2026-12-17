import type { Membership } from '@/types/api';

import { discountFor, findBenefit } from './benefits';

/**
 * What a consultation will cost with this membership. Mirrors the server's rule (a free
 * consultation first, then the consultation discount); the server's price at booking is final.
 */
export function consultationPrice(fee: number, membership?: Membership) {
  if (!membership || fee === 0) return { fee, note: undefined };
  if (membership.freeConsultationsLeft > 0) {
    return { fee: 0, note: `Free with your ${membership.plan.name} membership` };
  }
  const benefit = findBenefit(membership.benefits, 'consultation_discount');
  const discount = discountFor(fee, benefit);
  if (!benefit || discount === 0) return { fee, note: undefined };
  const what = benefit.type === 'percent' ? `${benefit.value}%` : `₹${benefit.value}`;
  return { fee: fee - discount, note: `${what} ${membership.plan.name} discount` };
}

/**
 * Said at checkout when booking for a family member: membership benefits are the account holder's
 * only. Undefined when the membership has nothing that would have applied to this kind of booking.
 */
export function familyNotCovered(
  membership: Membership | undefined,
  kind: 'consultation' | 'tests',
): string | undefined {
  if (!membership) return undefined;
  const applies =
    kind === 'consultation'
      ? membership.freeConsultationsLeft > 0 ||
        Boolean(findBenefit(membership.benefits, 'consultation_discount'))
      : Boolean(findBenefit(membership.benefits, 'diagnostics_discount'));
  if (!applies) return undefined;
  return `Your ${membership.plan.name} membership covers only you, so family members pay the full ${
    kind === 'consultation' ? 'fee' : 'price'
  }.`;
}
