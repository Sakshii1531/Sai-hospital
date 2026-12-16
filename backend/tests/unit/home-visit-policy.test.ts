import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import {
  coverage,
  DEFAULT_RULES,
  distanceKm,
  expiryFee,
  homeVisitFee,
  patientTerms,
} from '../../src/modules/home-visits/home-visit.policy.js';

const now = new Date('2026-12-16T06:30:00Z'); // 12:00 in the hospital
const today = '2026-12-16';
const hoursFromNow = (h: number) => new Date(now.getTime() + h * 3_600_000);
const rules = { ...DEFAULT_RULES, freeCancellationHours: 6, lateCancellationFee: 200, missedVisitFee: 300 };
const visit = (over: Partial<Parameters<typeof patientTerms>[0]> = {}) => ({
  status: 'booked' as const,
  startsAt: hoursFromNow(24),
  rescheduleCount: 0,
  held: 1300,
  ...over,
});

describe('home-visit fee', () => {
  it("takes the doctor's own fee, else the area's, else the default", () => {
    expect(homeVisitFee(650, 350, 500)).toEqual({ fee: 650, source: 'doctor' });
    expect(homeVisitFee(undefined, 350, 500)).toEqual({ fee: 350, source: 'area' });
    expect(homeVisitFee(undefined, undefined, 500)).toEqual({ fee: 500, source: 'default' });
    // A doctor who visits for free is not overridden by the area.
    expect(homeVisitFee(0, 350, 500)).toEqual({ fee: 0, source: 'doctor' });
  });
});

describe('coverage', () => {
  const main = { id: new Types.ObjectId().toString(), name: 'Main', latitude: 18.52, longitude: 73.85 };
  const east = { id: new Types.ObjectId().toString(), name: 'East', latitude: 18.5, longitude: 73.93 };
  const area = (pincode: string, branchId: string, fee?: number) => ({
    pincode,
    area: 'x',
    branchId: new Types.ObjectId(branchId),
    fee: fee ?? null,
    isActive: true,
  });

  it('finds the branch by PIN code, or by distance within its radius', () => {
    const r = {
      areas: [area('411001', main.id), area('411028', east.id, 350)],
      radii: [{ branchId: new Types.ObjectId(main.id), km: 5 }],
    };
    expect(coverage(r, [main, east], { pincode: '411028' })).toEqual([
      { branchId: east.id, branchName: 'East', by: 'pincode', areaFee: 350 },
    ]);
    expect(
      coverage(r, [main, east], { pincode: '411045', location: { latitude: 18.53, longitude: 73.86 } }),
    ).toMatchObject([{ branchId: main.id, by: 'radius' }]);
    // Far away, and not a listed PIN code.
    expect(
      coverage(r, [main, east], { pincode: '411045', location: { latitude: 19.07, longitude: 72.87 } }),
    ).toEqual([]);
  });

  it('ignores inactive areas and branches without a map location', () => {
    const r = {
      areas: [{ ...area('411001', main.id), isActive: false }],
      radii: [{ branchId: new Types.ObjectId(east.id), km: 50 }],
    };
    expect(
      coverage(r, [main, { ...east, latitude: null, longitude: null }], {
        pincode: '411001',
        location: { latitude: 18.5, longitude: 73.9 },
      }),
    ).toEqual([]);
  });

  it('measures distance on the map', () => {
    expect(
      distanceKm({ latitude: 18.52, longitude: 73.85 }, { latitude: 19.07, longitude: 72.87 }),
    ).toBeCloseTo(120, 0);
  });
});

describe("the patient's terms: one fee at most", () => {
  it('gives everything back early, and keeps the late-cancellation fee inside the cut-off', () => {
    expect(patientTerms(visit(), rules, today, now)).toMatchObject({
      canCancel: true,
      cancelRefund: 1300,
      cancelFee: 0,
    });
    expect(patientTerms(visit({ startsAt: hoursFromNow(2) }), rules, today, now)).toMatchObject({
      cancelRefund: 1100,
      cancelFee: 200,
      cancelFeeReason: 'late_cancellation',
    });
  });

  it('keeps the missed-visit fee once the doctor is on the way, or the patient was not home', () => {
    expect(
      patientTerms(visit({ status: 'on_the_way', startsAt: hoursFromNow(0.5) }), rules, today, now),
    ).toMatchObject({
      cancelFee: 300,
      cancelFeeReason: 'missed_visit',
    });
    const missed = visit({
      status: 'missed',
      miss: { by: 'patient', reason: 'Not home', at: now, validUntil: '2026-12-18' },
      missedFeeOwed: 300,
    });
    expect(patientTerms(missed, rules, today, now)).toMatchObject({
      cancelRefund: 1000,
      cancelFee: 300,
      canReschedule: true,
      rescheduleFree: true,
      rescheduleUntil: '2026-12-18',
    });
    // Moved to a new time after the miss: calling off later keeps that one fee, not the late fee on top.
    expect(
      patientTerms(visit({ startsAt: hoursFromNow(1), missedFeeOwed: 300 }), rules, today, now),
    ).toMatchObject({
      cancelFee: 300,
      cancelFeeReason: 'missed_visit',
    });
  });

  it("never charges for a miss on the hospital's side", () => {
    const missed = visit({
      status: 'missed',
      miss: { by: 'hospital', reason: 'Doctor unavailable', at: now, validUntil: '2026-12-18' },
      missedFeeOwed: 300,
    });
    const terms = patientTerms(missed, rules, today, now);
    expect(terms).toMatchObject({
      cancelRefund: 1300,
      cancelFee: 0,
      canReschedule: true,
      rescheduleFree: true,
    });
    expect(terms.rescheduleUntil).toBeUndefined();
    expect(expiryFee(missed, rules, 1300)).toEqual({ fee: 0 });
  });

  it('never keeps more than was paid', () => {
    expect(patientTerms(visit({ startsAt: hoursFromNow(1), held: 150 }), rules, today, now)).toMatchObject({
      cancelRefund: 0,
      cancelFee: 150,
    });
    expect(
      expiryFee({ miss: { by: 'patient', reason: 'x', at: now, validUntil: today } }, rules, 100),
    ).toEqual({
      fee: 100,
      feeReason: 'missed_visit',
    });
  });

  it('limits voluntary moves by the cut-off and the count; a missed visit past its last day is over', () => {
    expect(patientTerms(visit({ rescheduleCount: 2 }), rules, today, now)).toMatchObject({
      canReschedule: false,
      reschedulesLeft: 0,
    });
    expect(patientTerms(visit({ startsAt: hoursFromNow(1) }), rules, today, now).canReschedule).toBe(false);
    const lapsed = visit({
      status: 'missed',
      miss: { by: 'patient', reason: 'x', at: now, validUntil: '2026-12-15' },
    });
    expect(patientTerms(lapsed, rules, today, now)).toMatchObject({ canCancel: false, canReschedule: false });
  });
});
