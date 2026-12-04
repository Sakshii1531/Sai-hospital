import type { ReactNode } from 'react';

import { EmptyState, QueryState } from '@/components/feedback';
import { cn } from '@/lib/cn';
import type { MembershipPlan } from '@/types/api';

import { usePlans } from '../api';
import { PlanCard } from './PlanCard';

/**
 * The plans exactly as patients see them: active plans only, in price order.
 * Shared by the patient's Membership page and the admin's "Patient view" preview.
 */
export function PatientPlanList({
  footer,
  className,
}: {
  footer?: (plan: MembershipPlan) => ReactNode;
  className?: string;
}) {
  const plans = usePlans({ page: 1, limit: 20, isActive: 'true' });
  return (
    <QueryState
      query={plans}
      isEmpty={(d) => d.items.length === 0}
      empty={<EmptyState title="No plans available right now" />}
    >
      {({ items }) => (
        <div className={cn('grid gap-5 md:grid-cols-2 xl:grid-cols-3', className)}>
          {items.map((plan) => (
            <PlanCard key={plan.id} plan={plan} footer={footer?.(plan)} />
          ))}
        </div>
      )}
    </QueryState>
  );
}
