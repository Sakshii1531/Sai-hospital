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
