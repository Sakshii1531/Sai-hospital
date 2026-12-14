import { ChevronDown, MapPin } from 'lucide-react';
import { useRef, useState } from 'react';

import { useDismiss } from '@/hooks/use-dismiss';
import { cn } from '@/lib/cn';

import { branchNote, useSelectedBranch } from '../selection';
import { BranchOptions } from './BranchOptions';

/**
 * Desktop website: the branch in use, in the strip above the header on every page. Opens a
 * dropdown with every branch. (Phones and tablets have BranchPill.) Hidden for a single branch.
 */
export function BranchMenu() {
  const selection = useSelectedBranch();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, setOpen);

  const { branches, branch } = selection;
  if (!branch || branches.length < 2) return null;
  const note = branchNote(selection, branch);

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(
          'inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3 text-xs text-slate-900 shadow-xs transition-colors hover:border-brand-400 hover:bg-brand-50',
          open && 'border-brand-400 bg-brand-50',
        )}
      >
        <MapPin className="size-3.5 shrink-0 text-brand-600" aria-hidden="true" />
        <span className="sr-only">Branch: </span>
        <span className="max-w-64 truncate font-semibold">{branch.name}</span>
        {note && <span className="shrink-0 text-slate-500">({note})</span>}
        <ChevronDown
          className={cn('size-3.5 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-40 mt-2 max-h-[70dvh] w-96 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-900/10 motion-safe:animate-[card-in_120ms_ease-out]">
          <p className="px-1 pb-2 text-sm font-semibold text-slate-900">Choose your branch</p>
          <BranchOptions selection={selection} branchId={branch.id} onPicked={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
