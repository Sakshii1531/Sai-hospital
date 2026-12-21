import { AlarmClock } from 'lucide-react';

import { cn } from '@/lib/cn';
import { clockTime } from '@/lib/format';

import { minutesSince, spanLabel } from '../doctor-day';

/** A visit this many times its usual length is likely over and simply not closed: ask the doctor. */
const REMIND_AFTER = 2;

/**
 * For staff, on the dark "now serving" cards: how long the current consultation has lasted against
 * the doctor's usual slot, and when it would end. Running over is stated calmly: it is common.
 */
export function ConsultationProgress({
  calledAt,
  slotMinutes,
  now,
  remind,
}: {
  calledAt: string;
  slotMinutes: number;
  /** When the data on the page was last refreshed. */
  now: number;
  /**
   * The doctor's own card: who is with them, to ask (gently, never closing it for them) whether a
   * visit running far over is still going, or was finished and not closed.
   */
  remind?: string;
}) {
  const spent = minutesSince(calledAt, now);
  const over = spent - slotMinutes;
  const stillOpen = remind && spent >= slotMinutes * REMIND_AFTER;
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
      {stillOpen && (
        <p
          role="status"
          className="mt-3 flex items-start gap-2 rounded-lg bg-amber-300/15 px-3 py-2 text-sm text-amber-50 ring-1 ring-amber-200/40"
        >
          <AlarmClock className="mt-0.5 size-4 shrink-0 text-amber-200" aria-hidden="true" />
          <span>
            <span className="font-semibold">Still with {remind}?</span> Finish with a prescription, or mark
            the visit done if it is over.
          </span>
        </p>
      )}
    </div>
  );
}
