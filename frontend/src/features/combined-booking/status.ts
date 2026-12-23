import {
  CalendarClock,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Hourglass,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { CombinedBooking } from '@/types/api';

import { isDue, type BillItem } from './use-continue-to-bill';

export const BOOKING_STATUS: Record<
  CombinedBooking['status'],
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  upcoming: { label: 'Upcoming', tone: 'info', icon: CalendarClock },
  in_progress: { label: 'In progress', tone: 'warning', icon: Hourglass },
  partly_done: { label: 'Partly done', tone: 'info', icon: CircleDashed },
  partly_cancelled: { label: 'Partly cancelled', tone: 'warning', icon: CircleSlash },
  completed: { label: 'Completed', tone: 'success', icon: CircleCheck },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: CircleX },
};

/** The tests not cancelled (all of them once the whole order is), at the lab or at home. */
export const testsOf = (b: Pick<CombinedBooking, 'labOrder' | 'homeCollection'>): Array<{ name: string }> =>
  b.labOrder
    ? b.labOrder.items.filter((i) => !i.cancelledAt || b.labOrder!.status === 'cancelled')
    : (b.homeCollection?.tests ?? []);

export const countTests = (n: number) => `${n} lab test${n === 1 ? '' : 's'}`;

/** What the doctor part is called, wherever it takes place. */
export const DOCTOR_PART: Record<CombinedBooking['doctorAt'], string> = {
  hospital: 'Doctor consultation',
  video: 'Video consultation',
  home: 'Doctor home visit',
};
export const TESTS_PART: Record<CombinedBooking['testsAt'], string> = {
  lab: 'Lab tests',
  home: 'Home sample collection',
};

/**
 * Booked in the app and not paid yet: until when the parts waiting for the payment are held (the
 * first of them), or undefined when nothing is waiting.
 */
export function heldUntil(
  b: Pick<CombinedBooking, 'appointment' | 'labOrder' | 'homeVisit' | 'homeCollection'>,
) {
  const a = b.appointment;
  const holds = [
    // A home visit holds the doctor's time itself.
    b.homeVisit
      ? b.homeVisit.status === 'pending_payment' && b.homeVisit.holdExpiresAt
      : a.status === 'pending_payment' && a.holdExpiresAt,
    b.labOrder?.status === 'pending_payment' && b.labOrder.holdExpiresAt,
    b.homeCollection?.status === 'pending_payment' && b.homeCollection.holdExpiresAt,
  ].filter((x): x is string => typeof x === 'string');
  return holds.sort()[0];
}

/** Each part with what is still to pay for it, for the one bill. */
export function billItems(b: CombinedBooking): BillItem[] {
  const a = b.appointment;
  const v = b.homeVisit;
  const o = b.labOrder;
  const c = b.homeCollection;
  const doctor: BillItem = v
    ? {
        purpose: 'home_visit',
        referenceId: v.id,
        due: !['cancelled', 'expired'].includes(v.status) && v.paymentStatus === 'unpaid' && v.total > 0,
      }
    : {
        purpose: 'appointment',
        referenceId: a.id,
        due: !['cancelled', 'no_show', 'expired'].includes(a.status) && isDue(a, a.fee),
      };
  const tests: BillItem = o
    ? { purpose: 'lab_order', referenceId: o.id, due: o.status !== 'cancelled' && isDue(o, o.total) }
    : {
        purpose: 'home_collection',
        referenceId: c!.id,
        due: !['cancelled', 'rejected', 'expired'].includes(c!.status) && isDue(c!, c!.total),
      };
  return [doctor, tests];
}
