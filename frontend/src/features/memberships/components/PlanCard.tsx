import type { ReactNode } from 'react';

import { Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { MembershipPlan } from '@/types/api';

import { describeBenefits, formatValidity } from '../benefits';

export function PlanCard({
  plan,
  footer,
  className,
}: {
  plan: MembershipPlan;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-4 p-5', !plan.isActive && 'opacity-60', className)}>
      <div>
        <h3 className="text-base font-semibold">{plan.name}</h3>
        <p className="mt-1">
          <span className="tabular text-2xl font-semibold tracking-tight">{formatCurrency(plan.price)}</span>
          <span className="text-sm text-slate-500"> / {formatValidity(plan.validityDays)}</span>
        </p>
      </div>
      <ul className="flex-1 space-y-2 border-t border-slate-100 pt-4 text-sm">
        {describeBenefits(plan.benefits).map((b) => (
          <li key={b.key} className="flex gap-2.5">
            <b.icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
            <span className="text-slate-700">{b.text}</span>
          </li>
        ))}
      </ul>
      {footer}
    </Card>
  );
}
