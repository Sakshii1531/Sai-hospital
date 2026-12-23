import { useEffect, useEffectEvent, useRef } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Branch } from '@/types/api';

import { useBranches } from './api';
import {
  branchPosition,
  distanceKm,
  formatDistance,
  nearestBranch,
  resolveBranch,
  type Position,
} from './nearest';

interface BranchSelection {
  /** Remembered on this device. `chosen`: the patient picked it, so location doesn't override it. */
  branchId: string | null;
  chosen: boolean;
  /** This visit only: the patient's location is never saved or sent to the hospital. */
  position: Position | null;
  location: 'idle' | 'asking' | 'known' | 'unavailable';
  /**
   * Goes up whenever the patient picks a branch (or "nearest to me") themselves, even the same one
   * again: a page holding on to another branch, such as a booking, then follows. Not saved.
   */
  picks: number;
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
      picks: 0,
      choose: (branchId) => set({ branchId, chosen: true, picks: get().picks + 1 }),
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
      useBranchSelection.setState((s) => ({ picks: s.picks + 1 }));
      if (nearest) remember(nearest.id);
      else {
        if (branch) remember(branch.id);
        locate();
      }
    },
  };
}

export type SelectedBranch = ReturnType<typeof useSelectedBranch>;

/** Runs `onPick` when the patient switches branch anywhere on the page (its own bar or the header). */
export function useBranchPicked(onPick: () => void) {
  const picks = useBranchSelection((s) => s.picks);
  const seen = useRef(picks);
  const run = useEffectEvent(onPick);
  useEffect(() => {
    if (seen.current === picks) return;
    seen.current = picks;
    run();
  }, [picks]);
}

/** "Nearest • 2.1 km", "10 km", or "" when the distance isn't known. */
export function branchNote({ nearestId, distanceTo }: SelectedBranch, branch: Branch) {
  const km = distanceTo(branch);
  return [branch.id === nearestId && 'Nearest', km !== undefined && formatDistance(km)]
    .filter(Boolean)
    .join(' • ');
}
