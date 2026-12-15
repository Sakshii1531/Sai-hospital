import { Clock, Moon, Sun, Sunrise, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';

import { useAvailability } from '../api';
import { bookingDays } from '../booking-window';

const tile = (selected: boolean) =>
  cn(
    'rounded-lg border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
    selected
      ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
      : 'border-slate-200 bg-white text-slate-800 hover:border-brand-300 hover:bg-brand-50/40',
  );

export function DateStrip({
  value,
  onChange,
  until,
}: {
  value: string;
  onChange: (date: string) => void;
  /** The last day that can be picked (a missed booking's last valid day). */
  until?: string;
}) {
  // The day chosen on arrival (a follow-up may be weeks away) decides how far the strip goes.
  const [dates] = useState(() => bookingDays(value).filter((date) => !until || date <= until));
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chosen = strip.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (strip.current && chosen) strip.current.scrollLeft = chosen.offsetLeft - strip.current.offsetLeft - 80;
  }, []);
  return (
    <div
      ref={strip}
      className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
      role="listbox"
      aria-label="Date"
    >
      {dates.map((date, i) => (
        <button
          key={date}
          type="button"
          role="option"
          aria-selected={date === value}
          onClick={() => onChange(date)}
          className={cn(
            tile(date === value),
            'flex h-[4.5rem] w-16 shrink-0 snap-start flex-col items-center justify-center',
          )}
        >
          <span className={cn('text-[11px]', date === value ? 'text-brand-100' : 'text-slate-500')}>
            {i === 0 ? 'Today' : formatDate(date, { weekday: 'short' })}
          </span>
          <span className="text-lg leading-tight font-semibold">{formatDate(date, { day: 'numeric' })}</span>
          <span className={cn('text-[11px]', date === value ? 'text-brand-100' : 'text-slate-500')}>
            {formatDate(date, { month: 'short' })}
          </span>
        </button>
      ))}
    </div>
  );
}

const PARTS: Array<{ label: string; icon: LucideIcon; from: number; to: number }> = [
  { label: 'Morning', icon: Sunrise, from: 0, to: 12 },
  { label: 'Afternoon', icon: Sun, from: 12, to: 17 },
  { label: 'Evening', icon: Moon, from: 17, to: 24 },
];

/** Bookable slots for a doctor on a date, grouped by part of day; taken or past slots are disabled. */
export function SlotGrid({
  doctorId,
  date,
  value,
  onChange,
  noticeMinutes,
}: {
  doctorId: string;
  date: string;
  value: string;
  onChange: (time: string) => void;
  /** Online consultations: slots starting sooner than this can't be picked. */
  noticeMinutes?: number;
}) {
  const availability = useAvailability({ doctorId, date, noticeMinutes: noticeMinutes || undefined });

  if (availability.isPending) return <Spinner className="size-5 text-brand-600" />;
  if (availability.isError) return <Alert tone="error">Couldn't load slots. Try another date.</Alert>;

  const { slots, slotMinutes } = availability.data;
  if (slots.length === 0)
    return <p className="text-sm text-slate-500">The doctor has no OPD hours on this day.</p>;
  if (!slots.some((s) => s.available))
    return <p className="text-sm text-slate-500">No open slots left on this day. Please pick another date.</p>;

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-1.5 text-sm text-slate-700">
        <Clock className="size-4 text-brand-600" aria-hidden="true" />
        <span>
          Consultation duration: <span className="font-semibold">{slotMinutes} minutes</span>
        </span>
      </p>
      {Boolean(noticeMinutes) && date === hospitalToday() && (
        <p className="text-xs text-slate-500">
          Online slots can be booked up to {noticeMinutes} minutes before they start.
        </p>
      )}
      {PARTS.map(({ label, icon: Icon, from, to }) => {
        const part = slots.filter((s) => {
          const hour = Number(s.time.slice(0, 2));
          return hour >= from && hour < to;
        });
        if (part.length === 0) return null;
        const open = part.filter((s) => s.available).length;
        return (
          <div key={label}>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Icon className="size-4" aria-hidden="true" />
              {label}
              <span className="text-slate-400">· {open} open</span>
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {part.map((slot) => (
                <button
                  key={slot.time}
                  type="button"
                  disabled={!slot.available}
                  aria-pressed={slot.time === value}
                  onClick={() => onChange(slot.time)}
                  className={cn(
                    tile(slot.time === value),
                    'h-10 disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300 disabled:line-through',
                  )}
                >
                  {formatTimeOfDay(slot.time)}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
