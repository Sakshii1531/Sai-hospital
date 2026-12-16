import { CalendarCheck, Car, Check, House, ShieldCheck } from 'lucide-react';

import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';

import type { HomeVisit, HomeVisitStatus } from './api';
import { FEE_SOURCE_LABEL, statusOf } from './labels';

export function HomeVisitStatusBadge({ visit }: { visit: Pick<HomeVisit, 'status' | 'miss'> }) {
  const { label, tone } = statusOf(visit);
  return <Badge tone={tone}>{label}</Badge>;
}

/** Booked → Confirmed → On the way → Reached → Completed, as the doctor moves through them. */
const STEPS: Array<{ status: HomeVisitStatus; label: string; icon: typeof Check }> = [
  { status: 'booked', label: 'Booked', icon: CalendarCheck },
  { status: 'confirmed', label: 'Confirmed', icon: ShieldCheck },
  { status: 'on_the_way', label: 'On the way', icon: Car },
  { status: 'reached', label: 'Reached', icon: House },
  { status: 'completed', label: 'Done', icon: Check },
];

export function DispatchSteps({ status }: { status: HomeVisitStatus }) {
  const at = STEPS.findIndex((s) => s.status === status);
  if (at < 0) return null;
  return (
    <ol className="flex items-start" aria-label="Visit progress">
      {STEPS.map(({ status: step, label, icon: Icon }, i) => {
        const done = i <= at;
        return (
          <li
            key={step}
            className="flex flex-1 flex-col items-center gap-1 text-center"
            aria-current={i === at ? 'step' : undefined}
          >
            <div className="flex w-full items-center">
              <span
                className={cn('h-0.5 flex-1', i === 0 ? 'invisible' : done ? 'bg-brand-500' : 'bg-slate-200')}
              />
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full',
                  done ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-400',
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span
                className={cn(
                  'h-0.5 flex-1',
                  i === STEPS.length - 1 ? 'invisible' : i < at ? 'bg-brand-500' : 'bg-slate-200',
                )}
              />
            </div>
            <span
              className={cn(
                'text-[11px] leading-tight',
                done ? 'font-medium text-slate-800' : 'text-slate-400',
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Consultation + home-visit fee = total: the bill in full, before and after paying. */
export function PriceLines({
  pricing,
  discountReason,
}: {
  pricing: HomeVisit['pricing'];
  discountReason?: string;
}) {
  return (
    <dl className="space-y-1.5 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-slate-600">Doctor's consultation</dt>
        <dd className="tabular-nums">{formatCurrency(pricing.consultationBase)}</dd>
      </div>
      {pricing.discount > 0 && (
        <div className="flex justify-between gap-3 text-emerald-700">
          <dt>{discountReason ?? 'Discount'}</dt>
          <dd className="tabular-nums">−{formatCurrency(pricing.discount)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-3">
        <dt className="text-slate-600">{FEE_SOURCE_LABEL[pricing.feeSource]}</dt>
        <dd className="tabular-nums">{formatCurrency(pricing.homeVisitFee)}</dd>
      </div>
      <div className="flex justify-between gap-3 border-t border-slate-100 pt-1.5 font-semibold text-slate-900">
        <dt>Total, paid online now</dt>
        <dd className="tabular-nums">{formatCurrency(pricing.total)}</dd>
      </div>
    </dl>
  );
}
