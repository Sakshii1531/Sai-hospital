import { useState } from 'react';

import { FormActions } from '@/components/data';
import { Alert, Modal, SelectField, TextField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { PaymentPurpose } from '@/types/api';

import { useRecordCounterPayment } from '../api';
import { COUNTER_METHOD_OPTIONS } from '../labels';

export interface CounterPaymentItem {
  purpose: PaymentPurpose;
  referenceId: string;
  amount: number;
  /** e.g. "Consultation · Priya Sharma" */
  title: string;
}

type CounterMethod = (typeof COUNTER_METHOD_OPTIONS)[number]['value'];

/** Front desk: record money taken at the counter (cash, card machine, UPI QR). */
export function RecordPaymentModal({
  item,
  onClose,
}: {
  item: CounterPaymentItem | null;
  onClose: () => void;
}) {
  return (
    <Modal open={item !== null} onClose={onClose} title="Record payment">
      {item && <RecordPaymentForm item={item} onDone={onClose} />}
    </Modal>
  );
}

function RecordPaymentForm({ item, onDone }: { item: CounterPaymentItem; onDone: () => void }) {
  const [method, setMethod] = useState<CounterMethod>('cash');
  const [note, setNote] = useState('');
  const record = useRecordCounterPayment();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        record.mutate(
          { purpose: item.purpose, referenceId: item.referenceId, method, note: note.trim() || undefined },
          { onSuccess: onDone },
        );
      }}
    >
      {record.isError && <Alert tone="error">{getErrorMessage(record.error)}</Alert>}
      <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-sm text-slate-600">{item.title}</p>
        <p className="tabular text-xl font-semibold">{formatCurrency(item.amount)}</p>
      </div>
      <SelectField
        label="Paid by"
        value={method}
        onChange={(e) => setMethod(e.target.value as CounterMethod)}
        options={COUNTER_METHOD_OPTIONS}
      />
      <TextField
        label="Reference (optional)"
        placeholder="Card slip or UPI transaction no."
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <FormActions onCancel={onDone} isPending={record.isPending} submitLabel="Mark as paid" />
    </form>
  );
}
