import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/cn';

/**
 * A row of tabs switching what a page lists. On a phone the icon sits above a small label, so all of
 * them are in view at once.
 */
export function SegmentedTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  /** What the tabs are of, for screen readers. */
  label: string;
  tabs: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'grid rounded-lg bg-slate-200/60 p-1 sm:inline-flex',
        // Five don't fit one row of a phone.
        tabs.length > 4 ? 'grid-cols-3 gap-1 sm:gap-0' : 'auto-cols-fr grid-flow-col',
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={cn(
              'flex min-w-0 flex-col items-center gap-1 rounded-md px-0.5 py-2 text-[11px] leading-tight font-medium transition-colors',
              'sm:h-9 sm:flex-row sm:justify-center sm:gap-1.5 sm:px-3.5 sm:py-0 sm:text-sm sm:whitespace-nowrap',
              selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {tab.icon && <tab.icon className="size-4 shrink-0" aria-hidden="true" />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
