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

export function PaymentStatusBadge({ status }: { status: Payment['status'] }) {
  const { label, tone, icon } = PAYMENT_RECORD_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
