import { useId, useState } from 'react';

import { FormActions } from '@/components/data';
import { Alert, Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DeskArrival, DeskPart } from '@/types/api';

import { useDeskPayment } from '../api';
import { dueParts, testCount } from '../desk';
import { MethodPicker, type CounterMethod } from './MethodPicker';

interface Props {
  branchId?: string;
  onClose: () => void;
  /** With the booking as it is now, and how much was taken. */
  onPaid: (arrival: DeskArrival, amount: number) => void;
}

/** What is due for one booking, taken at the counter. Closed when `arrival` is null. */
export function CollectPaymentDialog({ arrival, ...props }: { arrival: DeskArrival | null } & Props) {
  return (
    <Modal open={arrival !== null} onClose={props.onClose} title="Collect payment">
      {arrival && <CollectForm arrival={arrival} {...props} />}
    </Modal>
  );
}

function CollectForm({ arrival: a, branchId, onClose, onPaid }: { arrival: DeskArrival } & Props) {
  const [method, setMethod] = useState<CounterMethod>('cash');
  const [only, setOnly] = useState<DeskPart | 'all'>('all');
  const pay = useDeskPayment(branchId);
  const name = useId();
  const due = dueParts(a);
  const total = due.reduce((sum, d) => sum + d.amount, 0);
  const amount = only === 'all' ? total : (due.find((d) => d.part === only)?.amount ?? 0);
  const what = { visit: 'Doctor visit', lab: testCount(a.lab?.tests ?? 0) };
  const choices = [
    { value: 'all' as const, label: 'Everything', price: total },
    ...due.map((d) => ({ value: d.part, label: what[d.part], price: d.amount })),
  ];
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        pay.mutate(
          { id: a.id, method, ...(only !== 'all' && { parts: [only] }) },
          { onSuccess: (updated) => onPaid(updated, amount) },
        );
      }}
    >
      {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
      <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium break-words text-slate-900">{a.name}</p>
          <p className="text-sm text-slate-500">
            {[a.visit?.doctor.name, a.bookingNo].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="tabular text-2xl font-semibold text-slate-900">{formatCurrency(amount)}</p>
      </div>
      {due.length > 1 && (
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Pay for</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {choices.map((c) => (
              <label
                key={c.value}
                className={cn(
                  'flex cursor-pointer justify-between gap-x-2 rounded-lg border px-3 py-2.5 text-sm sm:flex-col',
                  'has-focus-visible:ring-2 has-focus-visible:ring-brand-200',
                  only === c.value
                    ? 'border-brand-600 bg-brand-50 text-brand-800'
                    : 'border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name={name}
                  checked={only === c.value}
                  onChange={() => setOnly(c.value)}
                />
                <span>{c.label}</span>
                <span className="tabular font-semibold">{formatCurrency(c.price)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <MethodPicker value={method} onChange={(m) => m && setMethod(m)} />
      <FormActions
        onCancel={onClose}
        isPending={pay.isPending}
        submitLabel={`Mark ${formatCurrency(amount)} as paid`}
      />
    </form>
  );
}
