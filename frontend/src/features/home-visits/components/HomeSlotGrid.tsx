import { Car } from 'lucide-react';

import { Alert, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatTimeOfDay } from '@/lib/format';

import { useHomeAvailability } from '../api';

/**
 * The doctor's home-visit times on a day: their own home-visit hours, spaced by the travel time,
 * clear of the clinic hours and of anything booked, from the minimum notice on.
 */
export function HomeSlotGrid({
  doctorId,
  date,
  value,
  onChange,
  visitId,
}: {
  doctorId: string;
  date: string;
  value: string;
  onChange: (time: string) => void;
  /** Moving this visit: its own time doesn't count as taken. */
  visitId?: string;
}) {
  const availability = useHomeAvailability({ doctorId, date, ...(visitId && { visitId }) });

  if (availability.isPending) return <Spinner className="size-5 text-brand-600" />;
  if (availability.isError) return <Alert tone="error">Couldn't load the times. Try another date.</Alert>;

  const { slots, visitMinutes, travelBufferMinutes, minNoticeHours } = availability.data;
  if (slots.length === 0)
    return <p className="text-sm text-slate-500">The doctor makes no home visits on this day.</p>;

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-1.5 text-sm text-slate-700">
        <Car className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
        <span>
          About <span className="font-semibold">{visitMinutes} minutes</span> with the doctor at home. Times
          allow {travelBufferMinutes} minutes of travel and can be booked {minNoticeHours} hours ahead.
        </span>
      </p>
      {!slots.some((s) => s.available) ? (
        <p className="text-sm text-slate-500">
          No home-visit times left on this day. Please pick another date.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {slots.map((slot) => (
            <button
              key={slot.time}
              type="button"
              disabled={!slot.available}
              aria-pressed={slot.time === value}
              onClick={() => onChange(slot.time)}
              className={cn(
                'h-10 rounded-lg border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
                slot.time === value
                  ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-brand-300 hover:bg-brand-50/40',
                'disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300 disabled:line-through',
              )}
            >
              {formatTimeOfDay(slot.time)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
