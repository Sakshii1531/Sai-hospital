import { Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';

import { CHART_COLOR } from '../chart';

export interface RankedRow {
  key: string;
  label: string;
  value: number;
  /** Extra detail for the hover text, e.g. "38 completed". */
  note?: string;
}

/**
 * Parts compared on one baseline: one row per part, largest first, one hue, the value at each
 * bar's tip. Hover or focus a row for its share of the total.
 */
export function RankedBars({
  rows,
  formatValue,
  empty = 'Nothing in this period',
  dimmed,
}: {
  rows: RankedRow[];
  formatValue: (value: number) => string;
  empty?: string;
  dimmed?: boolean;
}) {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const max = sorted[0]?.value ?? 0;
  const total = sorted.reduce((sum, r) => sum + r.value, 0);
  if (total === 0) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;

  return (
    <ul className={cn('space-y-2.5 transition-opacity', dimmed && 'opacity-60')}>
      {sorted.map((r) => {
        const share = Math.round((r.value / total) * 100);
        return (
          // The tooltip's wrapper is inline: stretch it so the bar track spans the row.
          <li key={r.key} className="[&>span]:flex [&>span]:w-full">
            <Tooltip
              content={`${r.label}: ${formatValue(r.value)} (${share}% of total)${r.note ? ` · ${r.note}` : ''}`}
            >
              <div
                tabIndex={0}
                className="grid w-full grid-cols-[minmax(6rem,9rem)_1fr] items-center gap-3 rounded-md outline-offset-2 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <span className="truncate text-sm text-slate-700">{r.label}</span>
                <span className="flex items-center gap-2">
                  {r.value > 0 && (
                    <span
                      className="h-3.5 rounded-r-[4px]"
                      style={{ width: `${Math.max(1, (r.value / max) * 85)}%`, backgroundColor: CHART_COLOR }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="text-sm font-medium whitespace-nowrap text-slate-900 tabular-nums">
                    {formatValue(r.value)}
                  </span>
                </span>
              </div>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}
