import { Ban } from 'lucide-react';

import { Badge, Tooltip } from '@/components/ui';
import { ItemPaymentBadge } from '@/features/payments';
import type { Appointment } from '@/types/api';

/**
 * Payment state for staff. Visits that never took place and were never paid owe nothing. A missed
 * visit that is still valid may yet be paid for (a new time, or a walk-in).
 */
export function AppointmentPayment({ appointment: a }: { appointment: Appointment }) {
  const closed = a.status === 'cancelled' || a.status === 'no_show' || a.status === 'expired';
  if (closed && a.paymentStatus === 'unpaid') {
    return (
      <Tooltip
        content={
          a.status === 'no_show'
            ? 'The patient did not turn up, so no payment is collected for this visit.'
            : a.status === 'expired'
              ? 'The booking expired without being used, so no payment is collected.'
              : 'The appointment was cancelled, so no payment is collected.'
        }
      >
        <span
          tabIndex={0}
          className="inline-flex rounded outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <Badge tone="neutral" icon={Ban}>
            Not charged
          </Badge>
        </span>
      </Tooltip>
    );
  }
  return <ItemPaymentBadge status={a.paymentStatus} />;
}
