import { describe, expect, it } from 'vitest';

import { homeVisitSettingsSchema } from './home-visit-settings-schema';

const numbers = {
  defaultFee: '400',
  lateCancellationFee: '100',
  missedVisitFee: '200',
  freeCancellationHours: '2.5',
  visitMinutes: '30',
  travelBufferMinutes: '30',
  minNoticeHours: '2',
  maxDaysAhead: '14',
  validityDays: '7',
  rescheduleCutoffHours: '2',
  maxReschedules: '2',
  autoMissAfterMinutes: '60',
};
const area = { pincode: '411001', area: 'Camp', branchId: 'b1', fee: '', isActive: true };
const problems = (v: object) =>
  Object.fromEntries(
    (homeVisitSettingsSchema.safeParse({ numbers, areas: [], radii: [], ...v }).error?.issues ?? []).map(
      (i) => [i.path.join('.'), i.message],
    ),
  );

describe('home-visit settings', () => {
  it('turns what was typed into numbers; an empty area fee means the default', () => {
    const data = homeVisitSettingsSchema.parse({
      numbers,
      areas: [area, { ...area, pincode: '411002', fee: '0' }],
      radii: [{ branchId: 'b1', km: '5.5' }],
    });
    expect(data.numbers).toMatchObject({ defaultFee: 400, freeCancellationHours: 2.5 });
    expect(data.areas.map((a) => a.fee)).toEqual([null, 0]);
    expect(data.radii[0]!.km).toBe(5.5);
  });

  it('refuses an empty or impossible number instead of saving 0', () => {
    expect(
      problems({ numbers: { ...numbers, defaultFee: '', visitMinutes: '5', maxDaysAhead: '1.5' } }),
    ).toEqual({
      'numbers.defaultFee': 'Required',
      'numbers.visitMinutes': 'At least 10',
      'numbers.maxDaysAhead': 'Whole numbers only',
    });
  });

  it('checks every area and radius', () => {
    expect(
      problems({
        areas: [
          { ...area, fee: 'abc' },
          { ...area, pincode: '12' },
        ],
      }),
    ).toEqual({
      'areas.0.fee': 'Whole rupees, or leave empty',
      'areas.1.pincode': 'Enter a 6-digit PIN code',
    });
    expect(problems({ areas: [area, area] })).toEqual({
      'areas.1.pincode': 'Already listed for this branch',
    });
    expect(problems({ radii: [{ branchId: 'b1', km: '' }] })).toEqual({ 'radii.0.km': 'Required' });
  });
});
