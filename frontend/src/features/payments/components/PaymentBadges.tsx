import { Badge } from '@/components/ui';
import type { Payment } from '@/types/api';

import { ITEM_PAYMENT_STATUS, PAYMENT_RECORD_STATUS } from '../labels';

/** Payment state of an appointment or lab order. */
export function ItemPaymentBadge({ status }: { status: keyof typeof ITEM_PAYMENT_STATUS }) {
  const { label, tone, icon } = ITEM_PAYMENT_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}

export function PaymentStatusBadge({ payment }: { payment: Pick<Payment, 'status' | 'refunds'> }) {
  // A second payment for the same thing goes back whole: once it has, nothing is due any more.
  const returned =
    payment.status === 'refund_due' &&
    payment.refunds?.length &&
    payment.refunds.every((r) => r.status === 'done');
  const { label, tone, icon } = returned
    ? ITEM_PAYMENT_STATUS.refunded
    : PAYMENT_RECORD_STATUS[payment.status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
