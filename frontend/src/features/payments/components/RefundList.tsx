import { Banknote, RotateCcw } from 'lucide-react';

import { Badge, Button } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { Payment } from '@/types/api';

import { useCompleteRefund, useRetryRefund } from '../api';
import { REFUND_STATUS } from '../labels';

/**
 * What was given back of a payment, for staff: cash is handed over at the hospital and marked
 * here; an online refund the gateway refused can be tried again, or settled another way.
 */
export function RefundList({ payment: p }: { payment: Payment }) {
  const { can } = usePermissions();
  const complete = useCompleteRefund();
  const retry = useRetryRefund();
  const refunds = p.refunds ?? [];
  if (refunds.length === 0) return null;
  const error = complete.error ?? retry.error;
  const busy = complete.isPending || retry.isPending;

  const markGiven = (r: (typeof refunds)[number]) => {
    const reference = window.prompt(
      `Mark ${formatCurrency(r.amount)} as given back to ${p.patient.name}?\nReference or note (optional):`,
      '',
    );
    if (reference === null) return;
    complete.mutate({
      id: p.id,
      refundId: r.id,
      ...(reference.trim() && { reference: reference.trim().slice(0, 100) }),
    });
  };

  return (
    <ul className="mt-1.5 space-y-2" aria-label="Refunds">
      {refunds.map((r) => {
        const { staffLabel, tone } = REFUND_STATUS[r.status];
        return (
          <li key={r.id} className="space-y-1 text-xs text-slate-600">
            <p>
              {formatCurrency(r.amount)} · {r.label}
            </p>
            <Badge tone={tone}>{staffLabel}</Badge>
            {r.status === 'failed' && r.failureReason && <p className="text-red-700">{r.failureReason}</p>}
            {can('payments.manage') && (r.status === 'manual' || r.status === 'failed') && (
              <div className="flex flex-wrap gap-1.5">
                {r.status === 'failed' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => retry.mutate({ id: p.id, refundId: r.id })}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Try again
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => markGiven(r)}>
                  <Banknote className="size-3.5" aria-hidden="true" />
                  Mark given back
                </Button>
              </div>
            )}
          </li>
        );
      })}
      {error && (
        <li role="alert" className="text-xs text-red-700">
          {getErrorMessage(error)}
        </li>
      )}
    </ul>
  );
}
