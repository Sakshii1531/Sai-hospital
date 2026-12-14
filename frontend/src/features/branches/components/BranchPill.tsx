import { ChevronDown, MapPin } from 'lucide-react';
import { useState } from 'react';

import { BottomSheet } from '@/components/ui';

import { branchNote, type SelectedBranch } from '../selection';
import { BranchOptions } from './BranchOptions';

/**
 * The home screen's branch switcher, for the coloured header: "📍 City Center Branch
 * (Nearest • 2.1 km) ▾". Opens a sheet with every branch. Hidden for a single-branch hospital.
 */
export function BranchPill({ selection }: { selection: SelectedBranch }) {
  const [open, setOpen] = useState(false);
  const { branches, branch, ready } = selection;

  // Keeps the header from jumping when the branches arrive.
  if (!ready) return <div aria-hidden="true" className="h-10 w-48 animate-pulse rounded-full bg-white/15" />;
  if (!branch || branches.length < 2) return null;

  const note = branchNote(selection, branch);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="inline-flex h-10 max-w-full items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-sm text-white ring-1 ring-white/25 transition-transform ring-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.98]"
      >
        <MapPin className="size-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Branch: </span>
        <span className="truncate font-semibold">{branch.name}</span>
        {note && <span className="shrink-0 text-xs text-brand-50">({note})</span>}
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Choose your branch">
        <BranchOptions selection={selection} branchId={branch.id} onPicked={() => setOpen(false)} />
      </BottomSheet>
    </>
  );
}
