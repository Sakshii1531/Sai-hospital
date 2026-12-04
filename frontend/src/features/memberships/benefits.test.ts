import { describe, expect, it } from 'vitest';

import { discountFor, formatValidity, planBenefits } from './benefits';

describe('planBenefits', () => {
  it('words each chosen benefit from its values, in catalogue order', () => {
    expect(
      planBenefits({
        benefits: [
          { key: 'emergency_support' },
          { key: 'diagnostics_discount', type: 'flat', value: 200 },
          { key: 'consultation_discount', type: 'percent', value: 20 },
          { key: 'free_health_checkups', value: 1 },
        ],
      }),
    ).toEqual([
      '20% off doctor and specialist consultations',
      '₹200 off every lab test order',
      '1 free health check-up',
      'Emergency support: emergency consultation and ambulance service',
    ]);
  });
});

describe('discountFor', () => {
  it('takes a percentage, rounded', () => {
    expect(discountFor(555, { key: 'consultation_discount', type: 'percent', value: 10 })).toBe(56);
  });
  it('takes a flat amount, never more than the bill', () => {
    expect(discountFor(500, { key: 'diagnostics_discount', type: 'flat', value: 150 })).toBe(150);
    expect(discountFor(100, { key: 'diagnostics_discount', type: 'flat', value: 150 })).toBe(100);
  });
  it('is zero without a benefit', () => {
    expect(discountFor(500, undefined)).toBe(0);
  });
});

describe('formatValidity', () => {
  it.each([
    [365, '1 year'],
    [730, '2 years'],
    [180, '6 months'],
    [45, '45 days'],
  ])('%i days → %s', (days, text) => {
    expect(formatValidity(days)).toBe(text);
  });
});
