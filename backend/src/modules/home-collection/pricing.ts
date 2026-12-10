import type { Pricing } from './booking.model.js';

/**
 * The bill for a home collection, in whole rupees:
 * tests − membership discount + visit charge (waived above a threshold) + tax on all of it.
 */
export function priceBooking(input: {
  subtotal: number;
  discount: number;
  baseCharge: number;
  extraCharge: number;
  /** 0: the visit charge is never waived. */
  freeAbove: number;
  taxPercent: number;
}): Pricing {
  const discount = Math.min(Math.max(input.discount, 0), input.subtotal);
  const afterDiscount = input.subtotal - discount;
  const collectionCharge =
    input.freeAbove > 0 && afterDiscount >= input.freeAbove ? 0 : input.baseCharge + input.extraCharge;
  const taxable = afterDiscount + collectionCharge;
  const tax = Math.round((taxable * input.taxPercent) / 100);
  return {
    subtotal: input.subtotal,
    discount,
    collectionCharge,
    taxPercent: input.taxPercent,
    tax,
    total: taxable + tax,
  };
}

/**
 * What a patient gets back when they cancel: everything when early enough, otherwise everything
 * but the late-cancellation fee. Never more than is still unrefunded.
 */
export function cancellationRefund(input: {
  paid: number;
  alreadyRefunded: number;
  hoursBefore: number;
  freeCancellationHours: number;
  lateFeePercent: number;
}) {
  const refundable = Math.max(input.paid - input.alreadyRefunded, 0);
  if (refundable === 0) return 0;
  if (input.hoursBefore >= input.freeCancellationHours) return refundable;
  const fee = Math.round((input.paid * input.lateFeePercent) / 100);
  return Math.max(Math.min(input.paid - fee, refundable), 0);
}
