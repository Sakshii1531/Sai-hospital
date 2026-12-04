import { describe, expect, it } from 'vitest';

import type { Membership } from '@/types/api';

import { consultationPrice } from './pricing';

const membership = (overrides: Partial<Membership> = {}): Membership => ({
  id: 'm1',
  patient: { id: 'p1', name: 'Priya', email: 'priya@example.com' },
  plan: { id: 'plan1', name: 'Gold' },
  price: 1999,
  validityDays: 365,
  benefits: [
    { key: 'consultation_discount', type: 'percent', value: 20 },
    { key: 'free_consultations', value: 2 },
  ],
  freeConsultations: 2,
  freeConsultationsLeft: 1,
  freeCheckups: 0,
  freeCheckupsLeft: 0,
  status: 'active',
  soldBy: 'patient',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

describe('consultationPrice', () => {
  it('charges the full fee without a membership', () => {
    expect(consultationPrice(500)).toEqual({ fee: 500, note: undefined });
  });

  it('uses a free consultation first', () => {
    expect(consultationPrice(500, membership())).toEqual({ fee: 0, note: 'Free with your Gold membership' });
  });

  it('then applies the percentage discount', () => {
    expect(consultationPrice(500, membership({ freeConsultationsLeft: 0 }))).toEqual({
      fee: 400,
      note: '20% Gold discount',
    });
  });

  it('applies a flat discount', () => {
    const flat = membership({
      freeConsultationsLeft: 0,
      benefits: [{ key: 'consultation_discount', type: 'flat', value: 150 }],
    });
    expect(consultationPrice(500, flat)).toEqual({ fee: 350, note: '₹150 Gold discount' });
  });
});
