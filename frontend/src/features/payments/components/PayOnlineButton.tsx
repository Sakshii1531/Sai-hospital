import { CreditCard } from 'lucide-react';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { PaymentPurpose } from '@/types/api';

import { usePaymentConfig, usePayOnline } from '../api';

/**
 * "Pay ₹X" for a patient's unpaid item. Hidden when online payment is switched off
 * (the patient then pays at the counter, which `offlineHint` explains).
 */
export function PayOnlineButton({
  purpose,
  referenceId,
  amount,
  offlineHint = 'Pay at the hospital counter.',
  size,
}: {
  purpose: PaymentPurpose;
  referenceId: string;
  amount: number;
  offlineHint?: string;
  size?: 'sm' | 'md';
}) {
  const config = usePaymentConfig();
  const pay = usePayOnline();

  if (config.isPending) return null;
  if (!config.data?.onlineEnabled) return <p className="text-sm text-slate-600">{offlineHint}</p>;

  return (
    <div className="space-y-2">
      <Button size={size} isLoading={pay.isPending} onClick={() => pay.mutate({ purpose, referenceId })}>
        <CreditCard className="size-4" aria-hidden="true" />
        Pay {formatCurrency(amount)}
      </Button>
      {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
    </div>
  );
}
