import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';

import { CHART_COLOR, CHART_COLOR_ACTIVE, formatTick, GRID_COLOR, niceTicks } from '../chart';

interface Point {
  date: string;
  value: number;
}

const HEIGHT = 200;
const M = { top: 20, right: 8, bottom: 24, left: 52 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A column with a 4px rounded top and a square base. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

const day = (date: string) => formatDate(date, { day: 'numeric', month: 'short' });

/**
 * One series over days, as columns from a zero baseline. Hover or arrow keys show a day's value;
 * the peak day is labelled; "View as table" lists every value.
 */
export function ColumnChart({
  data,
  label,
  formatValue,
  currency = false,
  dimmed,
}: {
  data: Point[];
  /** What the values are, for the accessible name and table header, e.g. "Revenue". */
  label: string;
  formatValue: (value: number) => string;
  currency?: boolean;
  dimmed?: boolean;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;
  const max = Math.max(...data.map((d) => d.value), 0);
  const ticks = niceTicks(max);
  const top = ticks.at(-1) ?? 1;
  const band = data.length ? plotW / data.length : 0;
  // <= 24px thick, with at least a 2px surface gap between neighbours.
  const barW = Math.max(1, Math.min(24, band * 0.7, band - 2));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const peak = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(plotW / 64))));
  const current = active === null ? null : data[active];

  const onKey = (e: KeyboardEvent) => {
    if (!data.length) return;
    const next =
      e.key === 'ArrowRight'
        ? (active ?? -1) + 1
        : e.key === 'ArrowLeft'
          ? (active ?? data.length) - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? data.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    setActive(Math.min(data.length - 1, Math.max(0, next)));
  };

  return (
    <div className={cn('transition-opacity', dimmed && 'opacity-60')}>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${label} per day, ${day(data[0]?.date ?? '')} to ${day(data.at(-1)?.date ?? '')}. Highest ${formatValue(data[peak]?.value ?? 0)} on ${day(data[peak]?.date ?? '')}. Use the arrow keys to read each day.`}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
            className="block overflow-visible rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500"
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={M.left + plotW}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={GRID_COLOR}
                  strokeWidth={1}
                />
                <text
                  x={M.left - 8}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-slate-500 text-[11px] tabular-nums"
                >
                  {formatTick(t, currency)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = M.left + i * band + (band - barW) / 2;
              const h = M.top + plotH - y(d.value);
              return (
                <g key={d.date}>
                  {d.value > 0 && (
                    <path
                      d={columnPath(x, y(d.value), barW, h)}
                      fill={i === active ? CHART_COLOR_ACTIVE : CHART_COLOR}
                    />
                  )}
                  {/* The whole band is the hit target, not just the painted column. */}
                  <rect
                    x={M.left + i * band}
                    y={M.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    onPointerEnter={() => setActive(i)}
                  />
                  {i % labelEvery === 0 && (
                    <text
                      x={x + barW / 2}
                      y={HEIGHT - 6}
                      textAnchor="middle"
                      className="fill-slate-500 text-[11px]"
                    >
                      {day(d.date)}
                    </text>
                  )}
                </g>
              );
            })}
            {/* Label only the peak, so the chart doesn't drown in numbers. */}
            {max > 0 && active === null && (
              <text
                x={M.left + peak * band + band / 2}
                y={y(data[peak]!.value) - 6}
                textAnchor="middle"
                className="fill-slate-700 text-[11px] font-semibold"
              >
                {formatValue(data[peak]!.value)}
              </text>
            )}
          </svg>
        )}
        {current && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-white px-2.5 py-1.5 text-center shadow-lg ring-1 ring-slate-200"
            style={{
              left: Math.min(width - 50, Math.max(50, M.left + active * band + band / 2)),
              top: y(current.value) - 8,
            }}
          >
            <p className="text-sm font-semibold whitespace-nowrap text-slate-900">
              {formatValue(current.value)}
            </p>
            <p className="text-[11px] whitespace-nowrap text-slate-500">
              {formatDate(current.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            </p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-700">
          View as table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-1.5 font-medium">Date</th>
                <th className="px-3 py-1.5 text-right font-medium">{label}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5 text-slate-600">
                    {formatDate(d.date, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-900">
                    {formatValue(d.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
