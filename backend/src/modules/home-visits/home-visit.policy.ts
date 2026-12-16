import type {
  FeeReason,
  FeeSource,
  HomeVisit,
  HomeVisitArea,
  HomeVisitRadius,
  HomeVisitStatus,
} from './home-visit.model.js';

/** The rules with every default filled in (see home-visit.settings.ts). */
export interface HomeVisitRules {
  enabled: boolean;
  /** Home-visit fee when neither the doctor nor the area has one. */
  defaultFee: number;
  areas: HomeVisitArea[];
  radii: HomeVisitRadius[];
  /** Time with the patient, and the travel kept free before and after each visit. */
  visitMinutes: number;
  travelBufferMinutes: number;
  /** The earliest a home visit can be booked: this many hours ahead. */
  minNoticeHours: number;
  maxDaysAhead: number;
  /** Cancelled at least this many hours ahead: everything back. Later: the late-cancellation fee. */
  freeCancellationHours: number;
  lateCancellationFee: number;
  /** Kept when the patient wasn't home (or called it off with the doctor on the way). */
  missedVisitFee: number;
  /** Days after a miss the visit can still be used (a new time, free). */
  validityDays: number;
  rescheduleCutoffHours: number;
  maxReschedules: number;
  /** A visit nobody recorded this long after its time is taken as missed on the hospital's side. */
  autoMissAfterMinutes: number;
}

export const DEFAULT_RULES: HomeVisitRules = {
  enabled: true,
  defaultFee: 500,
  areas: [],
  radii: [],
  visitMinutes: 30,
  travelBufferMinutes: 30,
  minNoticeHours: 3,
  maxDaysAhead: 14,
  freeCancellationHours: 6,
  lateCancellationFee: 200,
  missedVisitFee: 300,
  validityDays: 2,
  rescheduleCutoffHours: 3,
  maxReschedules: 2,
  autoMissAfterMinutes: 120,
};

/** Kilometres between two points on the map (haversine). */
export function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export interface BranchPoint {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
}

export interface Cover {
  branchId: string;
  branchName: string;
  /** How the address is served: its PIN code is listed, or it lies within the branch's radius. */
  by: 'pincode' | 'radius';
  distanceKm?: number;
  /** The area's own fee, when the PIN code has one. */
  areaFee?: number;
}

/**
 * The branches whose doctors visit this address: by its PIN code (listed for the branch), or by
 * distance (within the branch's radius, when the patient shared where they are). A listed PIN code
 * comes first; nearer branches before farther ones.
 */
export function coverage(
  rules: Pick<HomeVisitRules, 'areas' | 'radii'>,
  branches: BranchPoint[],
  where: { pincode: string; location?: { latitude: number; longitude: number } },
): Cover[] {
  const found = new Map<string, Cover>();
  for (const area of rules.areas) {
    if (!area.isActive || area.pincode !== where.pincode) continue;
    const branch = branches.find((b) => b.id === area.branchId.toString());
    if (!branch) continue;
    found.set(branch.id, {
      branchId: branch.id,
      branchName: branch.name,
      by: 'pincode',
      ...(typeof area.fee === 'number' && { areaFee: area.fee }),
    });
  }
  if (where.location) {
    for (const radius of rules.radii) {
      const branch = branches.find((b) => b.id === radius.branchId.toString());
      if (!branch || branch.latitude === null || branch.longitude === null || radius.km <= 0) continue;
      const km = distanceKm(where.location, { latitude: branch.latitude, longitude: branch.longitude });
      if (km > radius.km) continue;
      const rounded = Math.round(km * 10) / 10;
      const listed = found.get(branch.id);
      found.set(
        branch.id,
        listed
          ? { ...listed, distanceKm: rounded }
          : { branchId: branch.id, branchName: branch.name, by: 'radius', distanceKm: rounded },
      );
    }
  }
  return [...found.values()].sort(
    (a, b) =>
      Number(a.by !== 'pincode') - Number(b.by !== 'pincode') || (a.distanceKm ?? 0) - (b.distanceKm ?? 0),
  );
}

/** The home-visit fee: the doctor's own, else the area's, else the hospital's default. */
export function homeVisitFee(
  doctorFee: number | undefined,
  areaFee: number | undefined,
  defaultFee: number,
): { fee: number; source: FeeSource } {
  if (typeof doctorFee === 'number') return { fee: doctorFee, source: 'doctor' };
  if (typeof areaFee === 'number') return { fee: areaFee, source: 'area' };
  return { fee: defaultFee, source: 'default' };
}

/** Statuses the patient can still call off themselves. */
const PATIENT_CANCELLABLE: HomeVisitStatus[] = [
  'pending_payment',
  'booked',
  'confirmed',
  'on_the_way',
  'missed',
];

type TermsVisit = Pick<HomeVisit, 'status' | 'startsAt' | 'rescheduleCount' | 'miss' | 'missedFeeOwed'> & {
  /** What was paid for it and is still with the hospital. */
  held: number;
};

export interface Terms {
  canCancel: boolean;
  /** What cancelling now gives back, and the one fee kept (if any), so the patient sees it first. */
  cancelRefund: number;
  cancelFee: number;
  cancelFeeReason?: FeeReason;
  canReschedule: boolean;
  /** A new time is free and doesn't count toward the limit (after a miss). */
  rescheduleFree: boolean;
  reschedulesLeft: number;
  /** The last day a missed visit can be given a new time (patient's side: the credit's window). */
  rescheduleUntil?: string;
}

/**
 * What the patient may do now and what it costs. One fee at most, never two:
 * - the hospital's side (the doctor couldn't come, a schedule change, nobody recorded the visit):
 *   nothing is kept: a new time free of charge, or everything back, the home-visit fee too;
 * - the patient wasn't home, or calls it off with the doctor already on the way: the missed-visit fee;
 * - called off inside `freeCancellationHours`: the late-cancellation fee;
 * - earlier: everything back.
 * A missed visit can be given a new time (free, not counted) until its last valid day; what was
 * paid stays as credit for it meanwhile. Once the patient missed one, calling the visit off later
 * keeps the missed-visit fee, and only that (a new miss on the hospital's side waives it).
 */
export function patientTerms(v: TermsVisit, rules: HomeVisitRules, today: string, now = new Date()): Terms {
  const hoursBefore = (v.startsAt.getTime() - now.getTime()) / 3_600_000;
  const missedValid = v.status === 'missed' && (v.miss?.validUntil ?? '') >= today;
  const hospitalSide = v.status === 'missed' && v.miss?.by === 'hospital';
  const canCancel = PATIENT_CANCELLABLE.includes(v.status) && (v.status !== 'missed' || missedValid);

  let fee = 0;
  let feeReason: FeeReason | undefined;
  if (canCancel && !hospitalSide && v.status !== 'pending_payment') {
    if (v.missedFeeOwed) {
      fee = v.missedFeeOwed;
      feeReason = 'missed_visit';
    } else if (v.status === 'on_the_way' || v.status === 'missed') {
      fee = rules.missedVisitFee;
      feeReason = 'missed_visit';
    } else if (hoursBefore < rules.freeCancellationHours) {
      fee = rules.lateCancellationFee;
      feeReason = 'late_cancellation';
    }
  }
  const kept = Math.min(fee, v.held);
  const reschedulesLeft = Math.max(rules.maxReschedules - v.rescheduleCount, 0);
  const voluntary =
    (v.status === 'booked' || v.status === 'confirmed') &&
    hoursBefore >= rules.rescheduleCutoffHours &&
    reschedulesLeft > 0;
  return {
    canCancel,
    cancelRefund: canCancel ? v.held - kept : 0,
    cancelFee: canCancel ? kept : 0,
    ...(canCancel && kept > 0 && { cancelFeeReason: feeReason }),
    canReschedule: voluntary || missedValid,
    rescheduleFree: missedValid,
    reschedulesLeft,
    ...(missedValid && !hospitalSide && { rescheduleUntil: v.miss!.validUntil }),
  };
}

/** What is kept when a missed visit is not used in time: the missed-visit fee on the patient's side, nothing on the hospital's. */
export function expiryFee(v: Pick<HomeVisit, 'miss' | 'missedFeeOwed'>, rules: HomeVisitRules, held: number) {
  if (v.miss?.by !== 'patient') return { fee: 0 };
  const fee = Math.min(v.missedFeeOwed ?? rules.missedVisitFee, held);
  return fee > 0 ? { fee, feeReason: 'missed_visit' as const } : { fee: 0 };
}

export const FEE_REASON_TEXT: Record<FeeReason, string> = {
  late_cancellation: 'late-cancellation fee',
  missed_visit: 'missed-visit fee',
};
