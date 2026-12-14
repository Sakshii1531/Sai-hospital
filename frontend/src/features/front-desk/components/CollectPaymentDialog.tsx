import { useState } from 'react';

import { FormActions } from '@/components/data';
import { Alert, Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { DeskVisit } from '@/types/api';

import { useDeskPayment } from '../api';
import { MethodPicker, type CounterMethod } from './MethodPicker';

/** The fee of one visit, taken at the counter. Closed when `visit` is null. */
export function CollectPaymentDialog({
  visit,
  branchId,
  onClose,
  onPaid,
}: {
  visit: DeskVisit | null;
  branchId?: string;
  onClose: () => void;
  onPaid: (visit: DeskVisit) => void;
}) {
  return (
    <Modal open={visit !== null} onClose={onClose} title="Collect payment">
      {visit && <CollectForm visit={visit} branchId={branchId} onClose={onClose} onPaid={onPaid} />}
    </Modal>
  );
}

function CollectForm({
  visit: v,
  branchId,
  onClose,
  onPaid,
}: {
  visit: DeskVisit;
  branchId?: string;
  onClose: () => void;
  onPaid: (visit: DeskVisit) => void;
}) {
  const [method, setMethod] = useState<CounterMethod>('cash');
  const pay = useDeskPayment(branchId);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        pay.mutate({ id: v.id, method }, { onSuccess: onPaid });
      }}
    >
      {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
      <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium break-words text-slate-900">{v.name}</p>
          <p className="text-sm text-slate-500">
            {v.doctor.name} · {v.bookingNo}
          </p>
        </div>
        <p className="tabular text-2xl font-semibold text-slate-900">{formatCurrency(v.fee)}</p>
      </div>
      <MethodPicker value={method} onChange={(m) => m && setMethod(m)} />
      <FormActions
        onCancel={onClose}
        isPending={pay.isPending}
        submitLabel={`Mark ${formatCurrency(v.fee)} as paid`}
      />
    </form>
  );
}
