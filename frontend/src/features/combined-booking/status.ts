import { CalendarClock, CircleCheck, CircleDashed, CircleX, Hourglass, type LucideIcon } from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { CombinedBooking } from '@/types/api';

export const BOOKING_STATUS: Record<
  CombinedBooking['status'],
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  upcoming: { label: 'Upcoming', tone: 'info', icon: CalendarClock },
  in_progress: { label: 'In progress', tone: 'warning', icon: Hourglass },
  partly_done: { label: 'Partly done', tone: 'info', icon: CircleDashed },
  completed: { label: 'Completed', tone: 'success', icon: CircleCheck },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: CircleX },
};

export const testsOf = (b: Pick<CombinedBooking, 'labOrder'>) =>
  b.labOrder.items.filter((i) => !i.cancelledAt || b.labOrder.status === 'cancelled');

export const countTests = (n: number) => `${n} lab test${n === 1 ? '' : 's'}`;

/**
 * Booked in the app and not paid yet: until when the parts waiting for the payment are held (the
 * first of them), or undefined when nothing is waiting.
 */
export function heldUntil(b: Pick<CombinedBooking, 'appointment' | 'labOrder'>) {
  const holds = [b.appointment, b.labOrder]
    .filter((part) => part.status === 'pending_payment' && part.holdExpiresAt)
    .map((part) => part.holdExpiresAt!);
  return holds.sort()[0];
}
