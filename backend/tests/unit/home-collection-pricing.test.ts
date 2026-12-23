import { describe, expect, it } from 'vitest';

import { cancellationRefund, priceBooking } from '../../src/modules/home-collection/pricing.js';
import { hospitalSideFailure, patientPolicy } from '../../src/modules/home-collection/policy.js';
import { DEFAULT_SETTINGS } from '../../src/modules/home-collection/settings.service.js';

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

describe('patientPolicy: one fee at most when cancelling', () => {
  // ₹1000 of tests + ₹100 home-visit fee, 10% tax: ₹1210 paid, of which the visit fee is ₹110.
  const pricing = {
    subtotal: 1000,
    discount: 0,
    collectionCharge: 100,
    taxPercent: 10,
    tax: 110,
    total: 1210,
  };
  const settings = { ...DEFAULT_SETTINGS, freeCancellationHours: 4, lateCancellationFeePercent: 20 };
  const now = new Date('2026-12-15T06:00:00Z');
  const booking = (patch: object) =>
    ({
      status: 'collection_failed',
      startsAt: new Date('2026-12-15T05:00:00Z'),
      paidAmount: 1210,
      refundedAmount: 0,
      rescheduleCount: 0,
      pricing,
      ...patch,
    }) as Parameters<typeof patientPolicy>[0];

  it("keeps only the home-visit fee when the patient wasn't there, and gives back the tests", () => {
    const p = patientPolicy(booking({ failure: { reason: 'patient_unavailable', at: now } }), settings, now);
    expect(p).toMatchObject({ cancelRefund: 1100, cancelFee: 110, cancelFeeReason: 'missed_visit' });
  });

  it('keeps nothing when the hospital could not take the sample', () => {
    const p = patientPolicy(
      booking({ failure: { reason: 'collection_unsuccessful', at: now } }),
      settings,
      now,
    );
    expect(p).toMatchObject({ cancelRefund: 1210, cancelFee: 0 });
    expect(p.cancelFeeReason).toBeUndefined();
    expect(hospitalSideFailure({ status: 'collection_failed', failure: { reason: 'other', at: now } })).toBe(
      true,
    );
  });

  it('keeps only the late-cancellation fee inside the cut-off', () => {
    const p = patientPolicy(
      booking({ status: 'assigned', startsAt: new Date('2026-12-15T07:00:00Z') }),
      settings,
      now,
    );
    expect(p).toMatchObject({ cancelRefund: 968, cancelFee: 242, cancelFeeReason: 'late_cancellation' });
  });

  it('uses the late-cancellation fee for a missed visit that was free of charge', () => {
    const free = { ...pricing, collectionCharge: 0, tax: 100, total: 1100 };
    const p = patientPolicy(
      booking({ pricing: free, paidAmount: 1100, failure: { reason: 'patient_refused', at: now } }),
      settings,
      now,
    );
    expect(p).toMatchObject({ cancelRefund: 880, cancelFee: 220, cancelFeeReason: 'late_cancellation' });
  });
});
