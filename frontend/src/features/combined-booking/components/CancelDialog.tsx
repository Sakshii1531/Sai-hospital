import { useMutation } from '@tanstack/react-query';
import { BadgeIndianRupee, CircleCheck } from 'lucide-react';

import { Alert, Button, Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';

/** What the patient is about to cancel, and everything they should know before they do. */
export interface Cancelling {
  title: string;
  /** What goes, e.g. "Lipid profile" or "Your visit to Dr. Rao". */
  what: string;
  /** What stays booked. Left out when nothing does. */
  keeps?: string;
  refund: number;
  /** Not paid yet: how much less there is to pay. */
  saves?: number;
  run: () => Promise<unknown>;
}

/** Asks before cancelling one part of a booking. Closed when `item` is null. */
export function CancelDialog({
  item,
  onClose,
  onDone,
}: {
  item: Cancelling | null;
  onClose: () => void;
  onDone: (item: Cancelling) => void;
}) {
  return (
    <Modal open={item !== null} onClose={onClose} title={item?.title ?? 'Cancel'}>
      {item && <Body item={item} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function Body({
  item,
  onClose,
  onDone,
}: {
  item: Cancelling;
  onClose: () => void;
  onDone: (item: Cancelling) => void;
}) {
  const cancel = useMutation({ mutationFn: item.run, onSuccess: () => onDone(item) });
  return (
    <div className="space-y-4 text-sm text-slate-700">
      <p>
        <strong className="font-semibold text-slate-900">{item.what}</strong> will be cancelled. This
        can&apos;t be undone.
      </p>
      <ul className="space-y-2.5 rounded-xl bg-slate-50 p-4">
        {item.keeps && (
          <li className="flex items-start gap-2.5">
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{item.keeps}</span>
          </li>
        )}
        <li className="flex items-start gap-2.5">
          <BadgeIndianRupee className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          {item.refund > 0 ? (
            <span>
              You get <strong className="font-semibold">{formatCurrency(item.refund)}</strong> back. Money
              paid online returns to the same account in 5 to 7 working days; money paid at the hospital is
              handed back at the reception.
            </span>
          ) : (
            <span>
              {item.saves ? `You pay ${formatCurrency(item.saves)} less.` : 'There is nothing to refund.'}
            </span>
          )}
        </li>
      </ul>
      {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Keep it
        </Button>
        <Button variant="danger" isLoading={cancel.isPending} onClick={() => cancel.mutate()}>
          Yes, cancel
        </Button>
      </div>
    </div>
  );
}
