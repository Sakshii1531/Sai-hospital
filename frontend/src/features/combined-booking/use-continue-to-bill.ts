import { useNavigate } from 'react-router';

import { payPath, useCreateBill } from '@/features/payments';

/** A booked item and whether it still has something to pay. */
export interface BillItem {
  purpose: 'appointment' | 'lab_order' | 'home_collection' | 'home_visit';
  referenceId: string;
  due: boolean;
}

export const isDue = (item: { paymentStatus: string }, amount: number) =>
  item.paymentStatus === 'unpaid' && amount > 0;

/**
 * After the patient has said yes or no to the second booking: the total bill to pay.
 * - Two items to pay: one combined bill, paid in one go.
 * - One item to pay: that item's own payment screen.
 * - Nothing to pay (free visit, fully discounted tests): straight to `done`.
 * Right after a booking (with a `heading` to show) the step is replaced in the history, so Back
 * never re-runs it.
 */
export function useContinueToBill(done: { to: string; state?: object }, heading?: string) {
  const navigate = useNavigate();
  const createBill = useCreateBill();
  const replace = heading !== undefined;

  /** `bookingPage`: where the two are shown together, once they are one booking. */
  const go = (items: BillItem[], bookingPage?: string) => {
    const due = items.filter((i) => i.due);
    const state = { ...(heading && { booked: heading }), ...(bookingPage && { back: bookingPage }) };
    if (due.length === 0)
      return void navigate(bookingPage ?? done.to, {
        replace,
        state: bookingPage ? undefined : done.state,
      });
    if (due.length === 1) {
      return void navigate(payPath(due[0]!.purpose, due[0]!.referenceId), { replace, state });
    }
    createBill.mutate(
      { items: due.map(({ purpose, referenceId }) => ({ purpose, referenceId })) },
      { onSuccess: (bill) => void navigate(payPath('combined', bill.id), { replace, state }) },
    );
  };

  return { go, isPending: createBill.isPending, error: createBill.error };
}
