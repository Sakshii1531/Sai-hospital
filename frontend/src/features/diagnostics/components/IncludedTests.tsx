import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/cn';
import type { DiagnosticTest } from '@/types/api';

/** How many of a package's tests show before "+N more". */
const SHOWN = 5;

/** A package's tests, as a short checklist ("+N more" opens the rest). */
export function IncludedTests({
  includes,
  className,
}: {
  includes: NonNullable<DiagnosticTest['includes']>;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? includes : includes.slice(0, SHOWN);
  const more = includes.length - SHOWN;
  return (
    <div className={cn('rounded-lg bg-slate-50 px-3 py-2.5', className)}>
      <p className="text-xs font-semibold text-slate-700">Includes {includes.length} tests</p>
      <ul className="mt-1.5 space-y-1 text-[13px] text-slate-600">
        {shown.map((i) => (
          <li key={i.id} className="flex items-start gap-1.5">
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{i.name}</span>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
          aria-expanded={open}
        >
          {open ? 'Show less' : `+${more} more`}
        </button>
      )}
    </div>
  );
}
