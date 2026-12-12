import { expect, it } from 'vitest';

import type { Branch } from '@/types/api';

import { distanceKm, formatDistance, nearestBranch, resolveBranch } from './nearest';

const branch = (id: string, latitude: number | null, longitude: number | null, isPrimary = false) =>
  ({ id, name: id, latitude, longitude, isPrimary }) as Branch;

const indore = { latitude: 22.7196, longitude: 75.8577 };
const bhopal = { latitude: 23.2599, longitude: 77.4126 };
const none = { branchId: null, chosen: false };

it('measures the distance between two places', () => {
  expect(distanceKm(indore, indore)).toBe(0);
  expect(distanceKm(indore, bhopal)).toBeGreaterThan(165);
  expect(distanceKm(indore, bhopal)).toBeLessThan(175);
  expect([0.01, 0.43, 2.44, 38.2].map(formatDistance)).toEqual(['50 m', '450 m', '2.4 km', '38 km']);
});

it('finds the nearest branch, ignoring those without a location', () => {
  const list = [branch('unset', null, null), branch('far', 23.25, 77.41), branch('near', 22.75, 75.89)];
  expect(nearestBranch(list, indore)?.id).toBe('near');
  expect(nearestBranch([list[0]!], indore)).toBeUndefined();
});

it('falls back from own choice to nearest, last nearest, main, then first branch', () => {
  const list = [branch('a', 23.25, 77.41), branch('b', 22.75, 75.89), branch('main', null, null, true)];
  expect(resolveBranch(list, { branchId: 'a', chosen: true }, indore)?.id).toBe('a');
  expect(resolveBranch(list, { branchId: 'a', chosen: false }, indore)?.id).toBe('b');
  expect(resolveBranch(list, { branchId: 'a', chosen: false }, null)?.id).toBe('a');
  expect(resolveBranch(list, none, null)?.id).toBe('main');
  expect(resolveBranch(list.slice(0, 2), none, null)?.id).toBe('a');
  // A branch that has since closed
  expect(resolveBranch(list, { branchId: 'closed', chosen: true }, null)?.id).toBe('main');
  expect(resolveBranch([], none, indore)).toBeUndefined();
});
