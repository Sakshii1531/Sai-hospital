import {
  BadgeCheck,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Gift,
  RotateCcw,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { Payment, PaymentMethod, PaymentPurpose } from '@/types/api';

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  online: 'Online',
  cash: 'Cash',
  card: 'Card machine',
  upi: 'UPI at counter',
};

export const COUNTER_METHOD_OPTIONS = (['cash', 'card', 'upi'] as const).map((value) => ({
  value,
  label: PAYMENT_METHOD_LABEL[value],
}));

export const PAYMENT_PURPOSE_LABEL: Record<PaymentPurpose, string> = {
  appointment: 'Consultation',
  membership: 'Membership',
  lab_order: 'Lab order',
  home_collection: 'Home sample collection',
  home_visit: 'Doctor home visit',
  combined: 'Consultation + lab tests',
};

/** Where a refund is: as the patient reads it, and as staff do. */
export const REFUND_STATUS: Record<
  NonNullable<Payment['refunds']>[number]['status'],
  { label: string; staffLabel: string; tone: BadgeTone }
> = {
  processing: { label: 'On its way to your account', staffLabel: 'Being sent online', tone: 'info' },
  done: { label: 'Refunded', staffLabel: 'Given back', tone: 'success' },
  manual: { label: 'Collect it at the reception', staffLabel: 'To give back', tone: 'warning' },
  // The hospital has to sort it out; the patient has nothing to do.
  failed: { label: 'The hospital is processing it', staffLabel: 'Failed, try again', tone: 'danger' },
};

type StatusStyle = { label: string; tone: BadgeTone; icon: LucideIcon };

export const PAYMENT_RECORD_STATUS: Record<Payment['status'], StatusStyle> = {
  paid: { label: 'Paid', tone: 'success', icon: CircleCheck },
  pending: { label: 'Awaiting payment', tone: 'neutral', icon: CircleDashed },
  failed: { label: 'Failed', tone: 'danger', icon: CircleAlert },
  refund_due: { label: 'Refund due', tone: 'warning', icon: RotateCcw },
};

/** Payment state of a payable item (appointment / lab order). */
export const ITEM_PAYMENT_STATUS: Record<'unpaid' | 'paid' | 'waived' | 'refunded', StatusStyle> = {
  unpaid: { label: 'Unpaid', tone: 'warning', icon: Wallet },
  paid: { label: 'Paid', tone: 'success', icon: BadgeCheck },
  waived: { label: 'Free', tone: 'success', icon: Gift },
  refunded: { label: 'Refunded', tone: 'neutral', icon: Undo2 },
};
