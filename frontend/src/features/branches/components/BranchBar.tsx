import { MapPin } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/cn';

import { formatDistance } from '../nearest';
import type { SelectedBranch } from '../selection';
import { BranchOptions } from './BranchOptions';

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
  const { branches, nearestId, distanceTo } = selection;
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
        <div className="mt-2 sm:max-w-md">
          <BranchOptions selection={selection} branchId={branch.id} onPicked={done} onLocating={onChange} />
        </div>
      )}
    </div>
  );
}
