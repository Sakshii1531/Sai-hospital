import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import { choosePrice } from '../../src/modules/appointments/appointment.pricing.js';

const membership = (patch: object = {}) => ({
  _id: new Types.ObjectId(),
  benefits: [{ type: 'consultation_discount' as const, valueType: 'percent' as const, value: 20 }] as never,
  freeConsultations: 1,
  freeConsultationsUsed: 1,
  ...patch,
});
const followUp = (charge: 'free' | 'discounted', discountPercent = 50) => ({
  rule: { charge, discountPercent, validityDays: 7 },
});

describe('the price of a visit', () => {
  it('is the fee when nothing applies', () => {
    expect(choosePrice(500, { membership: null, followUp: null })).toEqual({
      reason: 'standard',
      baseFee: 500,
      discount: 0,
      fee: 500,
    });
  });

  it('keeps the free consultation of a membership when the follow-up is free anyway', () => {
    const m = membership({ freeConsultationsUsed: 0 });
    const price = choosePrice(500, { membership: m, followUp: followUp('free') });
    expect(price).toMatchObject({ reason: 'follow_up', fee: 0 });
    expect(price).not.toHaveProperty('membershipId');
    expect(choosePrice(500, { membership: m, followUp: followUp('discounted') }).reason).toBe(
      'membership_free',
    );
    // The last free one was just taken by another booking.
    expect(
      choosePrice(500, { membership: m, followUp: followUp('discounted'), allowFreeConsultation: false }),
    ).toMatchObject({ reason: 'follow_up', fee: 250 });
  });

  it('gives a free doctor nothing to discount', () => {
    expect(choosePrice(0, { membership: membership(), followUp: followUp('free') }).reason).toBe('standard');
  });
});
