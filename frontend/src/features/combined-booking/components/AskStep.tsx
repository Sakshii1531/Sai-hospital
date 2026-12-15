import { CheckCircle2, Clock3, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Whole minutes left until `until` (at least 1 while any time is left), updated as they pass. */
function useMinutesLeft(until?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [until]);
  if (!until) return 0;
  const ms = Date.parse(until) - now;
  return ms > 0 ? Math.max(1, Math.ceil(ms / 60_000)) : 0;
}

/**
 * "Booked! Would you also like …?" The first booking is done whatever the answer: Yes opens the
 * second booking, No goes to the bill. `held`: booked in the app, so held until it is paid online
 * (at the bill) and not confirmed yet: "Slot held for 14 mins • Payment Pending".
 */
export function AskStep({
  done,
  summary,
  question,
  hint,
  icon: Icon,
  yesLabel,
  noLabel,
  onYes,
  onNo,
  isPending,
  held,
}: {
  done: string;
  summary: ReactNode;
  question: string;
  hint: string;
  icon: LucideIcon;
  yesLabel: string;
  noLabel: string;
  onYes: () => void;
  onNo: () => void;
  isPending?: boolean;
  /** `what` is held ("Slot") until `until`; `note` says what the payment confirms. */
  held?: { what: string; until: string; note: ReactNode };
}) {
  const minutes = useMinutesLeft(held?.until);
  const awaitingPayment = Boolean(held);
  const Done = awaitingPayment ? Clock3 : CheckCircle2;
  const title = held
    ? `${held.what} ${minutes > 0 ? `held for ${minutes} min${minutes === 1 ? '' : 's'}` : 'hold has ended'} • Payment Pending`
    : done;
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div
        className={cn(
          'flex items-start gap-3 rounded-2xl p-4 ring-1',
          awaitingPayment ? 'bg-amber-50 ring-amber-200/70' : 'bg-emerald-50 ring-emerald-200/70',
        )}
      >
        <Done
          className={cn('size-9 shrink-0', awaitingPayment ? 'text-amber-600' : 'text-emerald-600')}
          aria-hidden="true"
        />
        <div className={cn('min-w-0 text-sm', awaitingPayment ? 'text-amber-800' : 'text-emerald-800')}>
          <h1
            className={cn('text-base font-semibold', awaitingPayment ? 'text-amber-900' : 'text-emerald-900')}
          >
            {title}
          </h1>
          <div className="mt-0.5">{summary}</div>
          {held && <p className="mt-1.5">{held.note}</p>}
        </div>
      </div>

      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[17px] font-semibold text-slate-900">{question}</h2>
            <p className="mt-0.5 text-sm text-slate-600">{hint}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button size="lg" className="h-12 rounded-xl" onClick={onYes} disabled={isPending}>
            {yesLabel}
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="h-12 rounded-xl"
            onClick={onNo}
            isLoading={isPending}
          >
            {noLabel}
          </Button>
        </div>
      </section>
    </div>
  );
}
