import { Clock3 } from 'lucide-react';

import { clockTime } from '@/lib/format';
import type { PaymentPurpose } from '@/types/api';

import { PayOnlineButton } from './PayOnlineButton';

/**
 * An app booking waiting for its online payment: until when its time is held, and "Pay ₹X" to
 * confirm it. Not paid by then, the booking is released (the API lets it go).
 */
export function AwaitingPayment({
  purpose,
  referenceId,
  amount,
  holdUntil,
  size = 'sm',
}: {
  purpose: PaymentPurpose;
  referenceId: string;
  amount: number;
  holdUntil?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="space-y-2">
      <p className="flex items-start gap-1.5 text-xs font-medium text-amber-800">
        <Clock3 className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {holdUntil
          ? `Not confirmed yet. Pay by ${clockTime(holdUntil)} to confirm, or the booking is released.`
          : 'Not confirmed yet. Pay online to confirm this booking.'}
      </p>
      <PayOnlineButton
        size={size}
        purpose={purpose}
        referenceId={referenceId}
        amount={amount}
        offlineHint="Online payment is not available right now, so this booking can't be confirmed. Please try again later or contact the hospital."
      />
    </div>
  );
}
