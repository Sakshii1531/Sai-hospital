import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Branch } from '@/types/api';

import { useBranches } from './api';
import { branchPosition, distanceKm, nearestBranch, resolveBranch, type Position } from './nearest';

interface BranchSelection {
  /** Remembered on this device. `chosen`: the patient picked it, so location doesn't override it. */
  branchId: string | null;
  chosen: boolean;
  /** This visit only: the patient's location is never saved or sent to the hospital. */
  position: Position | null;
  location: 'idle' | 'asking' | 'known' | 'unavailable';
  choose: (branchId: string) => void;
  remember: (branchId: string) => void;
  locate: () => void;
}

export const useBranchSelection = create<BranchSelection>()(
  persist(
    (set, get) => ({
      branchId: null,
      chosen: false,
      position: null,
      location: 'idle',
      choose: (branchId) => set({ branchId, chosen: true }),
      remember: (branchId) => set({ branchId, chosen: false }),
      locate: () => {
        if (get().location === 'asking') return;
        // Missing on plain http (except localhost) and in some in-app browsers.
        if (!navigator.geolocation) return set({ location: 'unavailable' });
        set({ location: 'asking' });
        navigator.geolocation.getCurrentPosition(
          ({ coords }) =>
            set({
              position: { latitude: coords.latitude, longitude: coords.longitude },
              location: 'known',
            }),
          () => set({ location: 'unavailable' }),
          { timeout: 10_000, maximumAge: 10 * 60_000 },
        );
      },
    }),
    {
      name: 'selected-branch',
      partialize: ({ branchId, chosen }) => ({ branchId, chosen }),
    },
  ),
);

/**
 * The branch the patient's side of the site works with (doctors, lab tests, booking), chosen for
 * them: the nearest one, or the main branch when their location isn't known. Asks the browser for
 * the location once per visit, and only when there is more than one branch to choose between.
 */
export function useSelectedBranch({ enabled = true }: { enabled?: boolean } = {}) {
  const query = useBranches({ page: 1, limit: 100, isActive: 'true' }, { enabled });
  const { branchId, chosen, position, location, choose, remember, locate } = useBranchSelection();

  const branches = query.data?.items ?? [];
  const branch = resolveBranch(branches, { branchId, chosen }, position);
  const nearest = position ? nearestBranch(branches, position) : undefined;

  const shouldAsk = enabled && location === 'idle' && branches.length > 1 && branches.some(branchPosition);
  useEffect(() => {
    if (shouldAsk) locate();
  }, [shouldAsk, locate]);

  const nearestToSave = !chosen && nearest && nearest.id !== branchId ? nearest.id : undefined;
  useEffect(() => {
    if (nearestToSave) remember(nearestToSave);
  }, [nearestToSave, remember]);

  return {
    branches,
    branch,
    branchId: branch?.id ?? '',
    /** false only while the branches are loading (so lists don't load twice). */
    ready: !query.isPending,
    nearestId: nearest?.id,
    location,
    distanceTo: (b: Branch) => {
      const to = branchPosition(b);
      return position && to ? distanceKm(position, to) : undefined;
    },
    choose,
    /** Back to automatic, asking for the location again if it isn't known. */
    chooseNearest: () => {
      if (nearest) remember(nearest.id);
      else {
        if (branch) remember(branch.id);
        locate();
      }
    },
  };
}

export type SelectedBranch = ReturnType<typeof useSelectedBranch>;
