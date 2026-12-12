import { Check, LocateFixed, MapPin } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/cn';

import { formatDistance } from '../nearest';
import type { SelectedBranch } from '../selection';

/**
 * One quiet line saying which branch is being used ("Nearest branch: Sai Branch 1 · 2.4 km away")
 * with a "Change branch" link. Nothing to show when the hospital has a single branch.
 */
export function BranchBar({
  selection,
  branchId = selection.branchId,
  onChange,
  className,
}: {
  selection: SelectedBranch;
  /** When the page is tied to another branch than the selected one, e.g. by the chosen doctor. */
  branchId?: string;
  /** After the patient changes the branch. */
  onChange?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { branches, nearestId, location, distanceTo } = selection;
  const branch = branches.find((b) => b.id === branchId);
  if (!branch || branches.length < 2) return null;

  const km = distanceTo(branch);
  const done = () => {
    setOpen(false);
    onChange?.();
  };

  return (
    <div className={cn('text-sm', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="inline-flex min-w-0 items-center gap-1.5 text-slate-600" aria-live="polite">
          <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
          <span>
            {branch.id === nearestId ? 'Nearest branch' : 'Branch'}:{' '}
            <span className="font-medium text-slate-900">{branch.name}</span>
            {km !== undefined && ` · ${formatDistance(km)} away`}
          </span>
        </p>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="py-1 text-xs font-medium text-brand-700 hover:underline"
        >
          Change branch
        </button>
      </div>

      {open && (
        <div className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white sm:max-w-md">
          <button
            type="button"
            disabled={location === 'asking'}
            onClick={() => {
              selection.chooseNearest();
              // Without a location yet, stay open: the browser may refuse, and then they pick below.
              if (nearestId) done();
              else onChange?.();
            }}
            className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2 text-left font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60"
          >
            <LocateFixed className="size-4 shrink-0" aria-hidden="true" />
            {location === 'asking' ? 'Finding your location…' : 'Use the branch nearest to me'}
          </button>
          {location === 'unavailable' && (
            <p className="bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              We couldn&apos;t get your location. Allow it for this site in your browser, or choose a branch
              here.
            </p>
          )}
          {branches.map((b) => {
            const away = distanceTo(b);
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={b.id === branch.id}
                onClick={() => {
                  selection.choose(b.id);
                  done();
                }}
                className={cn(
                  'flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2 text-left hover:bg-slate-50',
                  b.id === branch.id && 'bg-brand-50/60',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900">{b.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {b.city}
                    {away !== undefined && ` · ${formatDistance(away)} away`}
                  </span>
                </span>
                {b.id === branch.id && (
                  <Check className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
