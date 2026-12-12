import { CircleCheck, CircleX, FlaskConical } from 'lucide-react';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';

import { useMockPay, usePaymentConfig, type PayableItem } from '../api';

/**
 * Testing only: pays for an item, or fails to, with one click and without leaving the page.
 * Shown only while the server uses its mock gateway, so never with real (Razorpay) payments.
 */
export function MockPayButtons({ item }: { item: PayableItem }) {
  const config = usePaymentConfig();
  const pay = useMockPay();
  if (config.data?.gateway !== 'mock') return null;

  const running = pay.isPending ? pay.variables.outcome : undefined;
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-amber-400 bg-white/70 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
        <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
        Test mode: no real money is charged
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
          disabled={pay.isPending}
          isLoading={running === 'success'}
          onClick={() => pay.mutate({ item, outcome: 'success' })}
        >
          <CircleCheck className="size-4" aria-hidden="true" />
          Mock payment success
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="border-red-200 text-red-700 hover:bg-red-50"
          disabled={pay.isPending}
          isLoading={running === 'failure'}
          onClick={() => pay.mutate({ item, outcome: 'failure' })}
        >
          <CircleX className="size-4" aria-hidden="true" />
          Mock payment failure
        </Button>
      </div>
      {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
    </div>
  );
}
