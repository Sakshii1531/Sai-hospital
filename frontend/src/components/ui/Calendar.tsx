import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { addMonths, clampDate, inRange, isDate, monthWeeks, weekdayOf } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { formatDate, WEEKDAYS } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';

const navClass =
  'flex size-9 shrink-0 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent';
const jumpClass =
  'h-9 rounded-md border border-slate-200 bg-white px-1.5 text-sm font-semibold text-slate-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';

const YEARS_AROUND = 10;

/**
 * A month of days to pick one from. Dates are "YYYY-MM-DD" in hospital time; days outside
 * `min`–`max` can't be picked. When the range is longer than a year, the month and year become
 * dropdowns, so a birth date isn't decades of clicks away.
 */
export function Calendar({
  label,
  value,
  onChange,
  min,
  max,
  openAt,
  isOpen,
  onJump,
  autoFocus = false,
  className,
}: {
  /** What is being picked, for screen readers. */
  label: string;
  /** "" when nothing is picked yet. */
  value: string;
  onChange: (date: string) => void;
  min?: string;
  max?: string;
  /** The date whose month shows first while nothing is picked (default: today). */
  openAt?: string;
  /** Days that can't be picked within the range (e.g. a doctor's days off). */
  isOpen?: (date: string) => boolean;
  /**
   * With a day picked, the month and year dropdowns move it too (same day, or the month's last),
   * not only the page: a date of birth is changed by its year alone.
   */
  onJump?: (date: string) => void;
  /** Move focus to the day, for a calendar that has just been opened. */
  autoFocus?: boolean;
  className?: string;
}) {
  const today = hospitalToday();
  const picked = isDate(value) ? value : '';
  const grid = useRef<HTMLTableElement>(null);
  // The day the arrow keys are on; its month is the one shown.
  const [cursor, setCursor] = useState(() => clampDate(picked || openAt || today, min, max));
  const [seen, setSeen] = useState(picked);
  if (picked !== seen) {
    // Picked elsewhere (the first free day, a "Today" button): show that month.
    setSeen(picked);
    if (picked) setCursor(clampDate(picked, min, max));
  }

  const focusDay = useRef(autoFocus);
  useEffect(() => {
    if (!focusDay.current) return;
    focusDay.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-date="${cursor}"]`)?.focus({ preventScroll: true });
  }, [cursor]);

  const show = (date: string) => setCursor(clampDate(date, min, max));
  /** A month or year chosen from the dropdowns: `months` on from the one shown. */
  const jump = (months: number) => {
    const shown = clampDate(addMonths(cursor, months), min, max);
    show(shown);
    if (!onJump || !picked) return;
    const from = Number(picked.slice(0, 4)) * 12 + Number(picked.slice(5, 7));
    const to = Number(shown.slice(0, 4)) * 12 + Number(shown.slice(5, 7));
    const moved = clampDate(addMonths(picked, to - from), min, max);
    if (moved !== picked && (!isOpen || isOpen(moved))) onJump(moved);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekdayOf(cursor)),
      End: () => addDays(cursor, 6 - weekdayOf(cursor)),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
    };
    const to = moves[e.key]?.();
    if (!to) return;
    e.preventDefault();
    const next = clampDate(to, min, max);
    if (next === cursor) return;
    focusDay.current = true;
    setCursor(next);
  };

  const month = cursor.slice(0, 7);
  const thisYear = Number(today.slice(0, 4));
  const from = min ?? `${thisYear - YEARS_AROUND}-01-01`;
  const to = max ?? `${thisYear + YEARS_AROUND}-12-31`;
  const canJump = addMonths(from, 12) < to;
  const firstYear = Math.min(Number(from.slice(0, 4)), Number(month.slice(0, 4)));
  const lastYear = Math.max(Number(to.slice(0, 4)), Number(month.slice(0, 4)));
  const title = formatDate(cursor, { month: 'long', year: 'numeric' });

  return (
    <div className={cn('w-full max-w-sm', className)}>
      <div className="flex items-center justify-between gap-1 pb-1.5">
        <button
          type="button"
          aria-label="Previous month"
          className={navClass}
          disabled={Boolean(min && month <= min.slice(0, 7))}
          onClick={() => show(addMonths(cursor, -1))}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
        {canJump ? (
          <div className="flex gap-1.5">
            <select
              aria-label="Month"
              className={jumpClass}
              value={month.slice(5)}
              onChange={(e) => jump(Number(e.target.value) - Number(month.slice(5)))}
            >
              {Array.from({ length: 12 }, (_, i) => {
                const m = String(i + 1).padStart(2, '0');
                const id = `${month.slice(0, 4)}-${m}`;
                return (
                  <option key={m} value={m} disabled={!inRange(id, min?.slice(0, 7), max?.slice(0, 7))}>
                    {formatDate(`${id}-01`, { month: 'short' })}
                  </option>
                );
              })}
            </select>
            <select
              aria-label="Year"
              className={jumpClass}
              value={month.slice(0, 4)}
              onChange={(e) => jump((Number(e.target.value) - Number(month.slice(0, 4))) * 12)}
            >
              {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => (
                <option key={i} value={lastYear - i}>
                  {lastYear - i}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-sm font-semibold text-slate-900" aria-live="polite">
            {title}
          </p>
        )}
        <button
          type="button"
          aria-label="Next month"
          className={navClass}
          disabled={Boolean(max && month >= max.slice(0, 7))}
          onClick={() => show(addMonths(cursor, 1))}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
      </div>
      <table ref={grid} role="grid" aria-label={label} className="w-full table-fixed" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" abbr={day} className="pb-1 text-xs font-medium text-slate-500">
                {day.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(cursor).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const selected = date === picked;
                const otherMonth = date.slice(0, 7) !== month;
                return (
                  <td key={date} role="gridcell" aria-selected={selected} className="p-0.5 text-center">
                    <button
                      type="button"
                      data-date={date}
                      aria-label={formatDate(date, {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                      aria-current={date === today ? 'date' : undefined}
                      tabIndex={date === cursor ? 0 : -1}
                      disabled={!inRange(date, min, max) || (isOpen !== undefined && !isOpen(date))}
                      onClick={() => {
                        setCursor(date);
                        onChange(date);
                      }}
                      className={cn(
                        'mx-auto flex h-9 w-full max-w-11 items-center justify-center rounded-lg text-sm font-medium transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-500',
                        'disabled:cursor-not-allowed disabled:font-normal disabled:text-slate-300',
                        selected
                          ? 'bg-brand-600 text-white disabled:bg-slate-200 disabled:text-slate-500'
                          : cn(
                              'enabled:hover:bg-brand-50 enabled:hover:text-brand-800',
                              otherMonth ? 'text-slate-500' : 'text-slate-900',
                              date === today && 'ring-1 ring-brand-400 ring-inset',
                            ),
                      )}
                    >
                      {Number(date.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
