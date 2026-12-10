import { CalendarX2 } from 'lucide-react';

import { Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';

import { useSlots } from '../api';
import { formatSlot } from '../status';

/**
 * Pick a day, then a collection window. Only windows with a free place and a technician on duty
 * can be picked; the rest say why. (The server checks again when booking, so a place taken in
 * the meantime is caught.)
 */
export function SlotPicker({
  pincode,
  branchId,
  days,
  date,
  slotStart,
  onChange,
}: {
  pincode?: string;
  branchId?: string;
  days: number;
  date: string;
  slotStart: string;
  onChange: (value: { date: string; slotStart: string }) => void;
}) {
  const today = hospitalToday();
  const dates = Array.from({ length: days + 1 }, (_, i) => addDays(today, i));
  const slots = useSlots({ date, ...(pincode ? { pincode } : { branchId }) }, Boolean(date));
  const day = slots.data;

  return (
    <div className="space-y-3">
      <div
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]"
        role="radiogroup"
        aria-label="Collection date"
      >
        {dates.map((d) => {
          const selected = d === date;
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange({ date: d, slotStart: '' })}
              className={cn(
                'flex w-16 shrink-0 flex-col items-center rounded-lg border px-2 py-2 text-center transition-colors',
                selected
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
              )}
            >
              <span className="text-[11px] uppercase">{d === today ? 'Today' : formatDate(d, { weekday: 'short' })}</span>
              <span className="text-lg leading-tight font-semibold">{formatDate(d, { day: 'numeric' })}</span>
              <span className="text-[11px]">{formatDate(d, { month: 'short' })}</span>
            </button>
          );
        })}
      </div>

      {!date ? (
        <p className="text-sm text-slate-500">Pick a day to see collection times.</p>
      ) : slots.isPending ? (
        <Spinner className="size-5 text-brand-600" />
      ) : slots.isError ? (
        <p className="text-sm text-red-700">Could not load times. Please try again.</p>
      ) : day?.closedReason ? (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <CalendarX2 className="size-4" aria-hidden="true" />
          No collections on this day: {day.closedReason}
        </p>
      ) : !day?.slots.some((s) => s.bookable) ? (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <CalendarX2 className="size-4" aria-hidden="true" />
          No times left on this day. Please try another day.
        </p>
      ) : null}

      {day && !day.closedReason && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Collection time">
          {day.slots.map((s) => {
            const selected = s.start === slotStart;
            return (
              <button
                key={s.start}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={!s.bookable}
                onClick={() => onChange({ date, slotStart: s.start })}
                className={cn(
                  'rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed',
                  selected
                    ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100'
                    : s.bookable
                      ? 'border-slate-200 bg-white hover:border-brand-300'
                      : 'border-slate-100 bg-slate-50 text-slate-400',
                )}
              >
                <span className="block font-medium">{formatSlot(s)}</span>
                <span className="block text-xs">
                  {s.bookable ? (s.available <= 2 ? `${s.available} left` : 'Available') : (s.reason ?? 'Unavailable')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
