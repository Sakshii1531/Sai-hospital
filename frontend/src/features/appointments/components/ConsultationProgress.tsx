import { cn } from '@/lib/cn';
import { clockTime } from '@/lib/format';

import { minutesSince, spanLabel } from '../doctor-day';

/**
 * For staff, on the dark "now serving" cards: how long the current consultation has lasted against
 * the doctor's usual slot, and when it would end. Running over is stated calmly: it is common.
 */
export function ConsultationProgress({
  calledAt,
  slotMinutes,
  now,
}: {
  calledAt: string;
  slotMinutes: number;
  /** When the data on the page was last refreshed. */
  now: number;
}) {
  const spent = minutesSince(calledAt, now);
  const over = spent - slotMinutes;
  return (
    <div className="mt-3">
      <div
        role="progressbar"
        aria-label="Consultation time"
        aria-valuemin={0}
        aria-valuemax={slotMinutes}
        aria-valuenow={Math.min(spent, slotMinutes)}
        aria-valuetext={`${spanLabel(spent)} of ${slotMinutes} min`}
        className="h-1.5 overflow-hidden rounded-full bg-white/20"
      >
        <div
          className={cn('h-full rounded-full', over > 0 ? 'bg-amber-300' : 'bg-white')}
          style={{ width: `${Math.min(100, (spent / slotMinutes) * 100)}%` }}
        />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-brand-50">
        <span>
          Started {clockTime(calledAt)} · {spanLabel(spent)} of {slotMinutes} min
        </span>
        <span className={cn('font-semibold', over > 0 && 'text-amber-200')}>
          {over > 0
            ? `${spanLabel(over)} over`
            : `until about ${clockTime(new Date(Date.parse(calledAt) + slotMinutes * 60_000).toISOString())}`}
        </span>
      </p>
    </div>
  );
}
