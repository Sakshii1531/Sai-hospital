import { describe, expect, it } from 'vitest';

import { cancellationRefund, priceBooking } from '../../src/modules/home-collection/pricing.js';

const base = { subtotal: 1000, discount: 0, baseCharge: 100, extraCharge: 50, freeAbove: 0, taxPercent: 0 };

describe('priceBooking', () => {
  it('adds the area visit charge and tax on the whole bill', () => {
    expect(priceBooking({ ...base, taxPercent: 5 })).toEqual({
      subtotal: 1000,
      discount: 0,
      collectionCharge: 150,
      taxPercent: 5,
      tax: 58,
      total: 1208,
    });
  });

  it('waives the visit charge at the threshold, after the discount', () => {
    expect(priceBooking({ ...base, freeAbove: 1000 }).collectionCharge).toBe(0);
    expect(priceBooking({ ...base, freeAbove: 1000, discount: 100 }).collectionCharge).toBe(150);
  });

  it('never discounts below zero', () => {
    expect(priceBooking({ ...base, discount: 5000 })).toMatchObject({ discount: 1000, total: 150 });
  });
});

describe('cancellationRefund', () => {
  const policy = { paid: 1000, alreadyRefunded: 0, freeCancellationHours: 4, lateFeePercent: 10 };

  it('refunds everything when early enough', () => {
    expect(cancellationRefund({ ...policy, hoursBefore: 5 })).toBe(1000);
  });

  it('keeps the late fee when close to the visit', () => {
    expect(cancellationRefund({ ...policy, hoursBefore: 1 })).toBe(900);
  });

  it('never refunds more than is left', () => {
    expect(cancellationRefund({ ...policy, alreadyRefunded: 950, hoursBefore: 1 })).toBe(50);
    expect(cancellationRefund({ ...policy, alreadyRefunded: 1000, hoursBefore: 10 })).toBe(0);
  });
});
