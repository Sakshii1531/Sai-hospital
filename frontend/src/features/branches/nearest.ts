import type { Branch } from '@/types/api';

export interface Position {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_KM = 6371;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance between two points on the globe (Haversine formula). */
export function distanceKm(a: Position, b: Position) {
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "450 m", "2.4 km", "38 km". */
export function formatDistance(km: number) {
  if (km < 0.95) return `${Math.max(50, Math.round(km * 20) * 50)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** undefined while the admin hasn't set the branch's location. */
export function branchPosition(branch: Branch): Position | undefined {
  const { latitude, longitude } = branch;
  return latitude == null || longitude == null ? undefined : { latitude, longitude };
}

export function nearestBranch(branches: Branch[], from: Position): Branch | undefined {
  let best: { branch: Branch; km: number } | undefined;
  for (const branch of branches) {
    const position = branchPosition(branch);
    if (!position) continue;
    const km = distanceKm(from, position);
    if (!best || km < best.km) best = { branch, km };
  }
  return best?.branch;
}

/**
 * The branch to use, in order: the one the patient chose themselves, the nearest one, the one
 * found nearest last time, the hospital's main branch, the first branch. A saved branch that has
 * since closed is skipped.
 */
export function resolveBranch(
  branches: Branch[],
  saved: { branchId: string | null; chosen: boolean },
  position: Position | null,
): Branch | undefined {
  const savedBranch = branches.find((b) => b.id === saved.branchId);
  if (savedBranch && saved.chosen) return savedBranch;
  return (
    (position && nearestBranch(branches, position)) ||
    savedBranch ||
    branches.find((b) => b.isPrimary) ||
    branches[0]
  );
}
