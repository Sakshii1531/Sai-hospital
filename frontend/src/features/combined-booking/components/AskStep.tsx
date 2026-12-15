import { CheckCircle2, Clock3, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

/**
 * "Booked! Would you also like …?" The first booking is done whatever the answer: Yes opens the
 * second booking, No goes to the bill. `awaitingPayment`: booked in the app, so held until it is
 * paid online (at the bill), not confirmed yet.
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
  awaitingPayment,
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
  awaitingPayment?: boolean;
}) {
  const Done = awaitingPayment ? Clock3 : CheckCircle2;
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
          <h1 className={cn('text-base font-semibold', awaitingPayment ? 'text-amber-900' : 'text-emerald-900')}>
            {done}
          </h1>
          <div>{summary}</div>
          {awaitingPayment && (
            <p className="mt-1">Not confirmed yet: it is confirmed once you pay online at the next step.</p>
          )}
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
