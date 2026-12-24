import { useState } from 'react';

import { FormActions } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Modal, TextAreaField, TextField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { Membership, MembershipDetails } from '@/types/api';

import { useCancelMembership, useMembershipDetails } from '../memberships.api';

/**
 * Cancelling a membership: what it has already given (bookings it discounted, free visits and
 * check-ups used) is shown first, so staff choose the refund knowing it. Its benefits stop at once.
 */
export function CancelMembershipDialog({
  membership,
  onClose,
}: {
  membership?: Membership;
  onClose: () => void;
}) {
  const details = useMembershipDetails(membership?.id);
  return (
    <Modal
      open={Boolean(membership)}
      onClose={onClose}
      title={membership ? `Cancel ${membership.patient.name}'s ${membership.plan.name} membership` : ''}
    >
      <QueryState query={details}>
        {(d) => <CancelForm key={d.membership.id} details={d} onDone={onClose} />}
      </QueryState>
    </Modal>
  );
}

function CancelForm({ details: d, onDone }: { details: MembershipDetails; onDone: () => void }) {
  const m = d.membership;
  const cancel = useCancelMembership();
  const [refund, setRefund] = useState(String(d.suggestedRefund));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<{ refund?: string; reason?: string }>({});
  // An empty box is not ₹0: the amount has to be typed.
  const amount = refund.trim() === '' ? Number.NaN : Number(refund);
  const paidAtCounter = m.soldBy === 'admin';

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const next = {
          ...(!(Number.isInteger(amount) && amount >= 0 && amount <= d.refundable) && {
            refund: `Enter an amount from ₹0 to ${formatCurrency(d.refundable)}`,
          }),
          ...(reason.trim().length < 3 && { reason: 'Say why it is cancelled' }),
        };
        setError(next);
        if (next.refund || next.reason) return;
        cancel.mutate({ id: m.id, reason: reason.trim(), refundAmount: amount }, { onSuccess: onDone });
      }}
    >
      {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}

      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
        <div>
          <dt className="text-xs text-slate-500">Member ID</dt>
          <dd className="font-mono font-semibold">{m.memberNo ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Status</dt>
          <dd className="font-medium capitalize">{m.status}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Paid</dt>
          <dd className="font-medium">{formatCurrency(m.price)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Can be refunded</dt>
          <dd className="font-medium">{formatCurrency(d.refundable)}</dd>
        </div>
      </dl>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Benefits already used</h3>
        <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {d.usage.map((u) => (
            <li key={u.label} className="flex justify-between gap-3 px-3 py-2">
              <span className="text-slate-700">
                {u.label} · {u.count}
              </span>
              <span className="tabular text-slate-900">−{formatCurrency(u.saved)}</span>
            </li>
          ))}
          {m.freeConsultations > 0 && (
            <li className="flex justify-between gap-3 px-3 py-2 text-slate-700">
              <span>Free consultations</span>
              <span className="tabular">
                {d.freeConsultationsUsed} of {m.freeConsultations} used
              </span>
            </li>
          )}
          {m.freeCheckups > 0 && (
            <li className="flex justify-between gap-3 px-3 py-2 text-slate-700">
              <span>Free health check-ups</span>
              <span className="tabular">
                {d.freeCheckupsUsed} of {m.freeCheckups} used
              </span>
            </li>
          )}
          {d.usage.length === 0 && m.freeConsultations === 0 && m.freeCheckups === 0 && (
            <li className="px-3 py-2 text-slate-500">No benefits used yet.</li>
          )}
          <li className="flex justify-between gap-3 bg-slate-50 px-3 py-2 font-semibold">
            <span>Saved so far</span>
            <span className="tabular">{formatCurrency(d.totalSaved)}</span>
          </li>
        </ul>
      </section>

      <TextField
        label="Refund (₹)"
        type="number"
        inputMode="numeric"
        min={0}
        max={d.refundable}
        value={refund}
        onChange={(e) => setRefund(e.target.value)}
        error={error.refund}
        hint={`Suggested: ${formatCurrency(d.suggestedRefund)} (paid less what it saved). 0 keeps the whole price.`}
      />
      <TextAreaField
        label="Reason"
        rows={2}
        maxLength={300}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={error.reason}
      />
      <Alert tone="info">
        Benefits stop at once; bookings already made keep their price.{' '}
        {paidAtCounter
          ? 'Paid at the counter: hand the refund back and mark it done in Payments › Refunds.'
          : 'Paid online: the refund goes back to the patient’s payment method.'}
      </Alert>
      <FormActions
        onCancel={onDone}
        isPending={cancel.isPending}
        submitLabel={
          amount > 0
            ? `Cancel and refund ${formatCurrency(amount)}`
            : amount === 0
              ? 'Cancel without refund'
              : 'Cancel membership'
        }
      />
    </form>
  );
}
