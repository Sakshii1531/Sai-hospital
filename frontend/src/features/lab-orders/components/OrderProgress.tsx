import { CalendarX2, Check, CircleX, Clock3 } from 'lucide-react';

import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { LabOrderStatus } from '@/types/api';

import { LAB_ORDER_STATUS } from '../status';

const FLOW: LabOrderStatus[] = ['ordered', 'sample_collected', 'processing', 'report_ready'];

/** Where a lab order is, as a four-step tracker (or a cancelled notice). */
export function OrderProgress({ status, expiryRefund }: { status: LabOrderStatus; expiryRefund?: number }) {
  if (status === 'cancelled') {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
        <CircleX className="size-4" aria-hidden="true" />
        This order was cancelled
      </p>
    );
  }
  if (status === 'expired') {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700">
        <CalendarX2 className="size-4" aria-hidden="true" />
        Expired: the sample wasn't given within the booking's validity.
        {expiryRefund
          ? ` ${formatCurrency(expiryRefund)} is refunded to you by the hospital's policy.`
          : ''}{' '}
        Please book the tests again.
      </p>
    );
  }
  if (status === 'pending_payment') {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
        <Clock3 className="size-4" aria-hidden="true" />
        Awaiting payment: these tests are confirmed once paid online
      </p>
    );
  }
  const reached = FLOW.indexOf(status);
  return (
    <ol className="grid grid-cols-4" aria-label={`Progress: ${LAB_ORDER_STATUS[status].label}`}>
      {FLOW.map((step, i) => {
        const done = i <= reached;
        const { label, icon: Icon } = LAB_ORDER_STATUS[step];
        return (
          <li
            key={step}
            className="relative flex flex-col items-center gap-1.5 text-center"
            aria-current={i === reached ? 'step' : undefined}
          >
            {i > 0 && (
              <span
                className={cn(
                  'absolute top-4 right-1/2 h-0.5 w-full -translate-y-1/2',
                  i <= reached ? 'bg-brand-600' : 'bg-slate-200',
                )}
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                'relative z-10 flex size-8 items-center justify-center rounded-full',
                done ? 'bg-brand-600 text-white' : 'border-2 border-slate-200 bg-white text-slate-300',
              )}
            >
              {i < reached ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Icon className="size-4" aria-hidden="true" />
              )}
            </span>
            <span
              className={cn(
                'text-[11px] leading-tight sm:text-xs',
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
