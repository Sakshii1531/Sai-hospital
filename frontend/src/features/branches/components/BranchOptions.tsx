import { Check, Clock, LocateFixed, MapPin } from 'lucide-react';

import { cn } from '@/lib/cn';
import type { Branch } from '@/types/api';

import { branchPosition, formatDistance } from '../nearest';
import type { SelectedBranch } from '../selection';

/** "12 MG Road, Indore": the city only when the address doesn't already name it. */
const areaOf = ({ address, city }: Branch) =>
  address.toLowerCase().includes(city.toLowerCase()) ? address : `${address}, ${city}`;

/**
 * Every branch with its area, distance and timings, nearest first: one tap switches to it. Shown
 * inside the home screen's branch sheet and under the "Change branch" link of other pages.
 */
export function BranchOptions({
  selection,
  branchId,
  onPicked,
  onLocating,
}: {
  selection: SelectedBranch;
  /** The one marked as current. */
  branchId: string;
  /** A branch is picked: close. */
  onPicked: () => void;
  /** "Nearest to me" was tapped but the browser is still finding out where that is: stay open. */
  onLocating?: () => void;
}) {
  const { branches, nearestId, location, distanceTo } = selection;
  // Branches whose distance isn't known keep their order, after the others.
  const sorted = [...branches].sort((a, b) => (distanceTo(a) ?? Infinity) - (distanceTo(b) ?? Infinity) || 0);

  return (
    <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">
      {/* Of no use until the admin has set where the branches are. */}
      {branches.some(branchPosition) && (
        <button
          type="button"
          disabled={location === 'asking'}
          onClick={() => {
            selection.chooseNearest();
            // Without a location yet, stay open: the browser may refuse, and then they pick below.
            if (nearestId) onPicked();
            else onLocating?.();
          }}
          className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2 text-left font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60"
        >
          <LocateFixed className="size-4 shrink-0" aria-hidden="true" />
          {location === 'asking' ? 'Finding your location…' : 'Use the branch nearest to me'}
        </button>
      )}
      {location === 'unavailable' && (
        <p className="bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
          We couldn&apos;t get your location. Allow it for this site in your browser, or choose a branch here.
        </p>
      )}
      {sorted.map((b) => {
        const away = distanceTo(b);
        const current = b.id === branchId;
        return (
          <button
            key={b.id}
            type="button"
            aria-pressed={current}
            onClick={() => {
              selection.choose(b.id);
              onPicked();
            }}
            className={cn(
              'flex min-h-11 w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-50',
              current && 'bg-brand-50/60',
            )}
          >
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium text-slate-900">{b.name}</span>
                {b.id === nearestId && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    Nearest
                  </span>
                )}
              </span>
              <span className="flex items-start gap-1.5 text-xs text-slate-500">
                <MapPin className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                <span className="line-clamp-2">{areaOf(b)}</span>
              </span>
              {b.timings && (
                <span className="flex items-start gap-1.5 text-xs text-slate-500">
                  <Clock className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                  {b.timings}
                </span>
              )}
            </span>
            {away !== undefined && (
              <span className="shrink-0 text-xs font-medium text-slate-700">{formatDistance(away)}</span>
            )}
            <Check
              className={cn('size-4 shrink-0 text-brand-600', !current && 'invisible')}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}
