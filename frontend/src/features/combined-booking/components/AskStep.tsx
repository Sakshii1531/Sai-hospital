import { CheckCircle2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui';

/**
 * "Booked! Would you also like …?" The first booking is done whatever the answer: Yes opens the
 * second booking, No goes to the bill.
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
}) {
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200/70">
        <CheckCircle2 className="size-9 shrink-0 text-emerald-600" aria-hidden="true" />
        <div className="min-w-0">
          <h1 className="font-semibold text-emerald-900">{done}</h1>
          <div className="text-sm text-emerald-800">{summary}</div>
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
