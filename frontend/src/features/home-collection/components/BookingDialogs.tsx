import { useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, TextAreaField, TextField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import { orEmpty, requiredReason, rupeesUpTo } from '@/lib/schemas';

import { useCancelHomeCollection, useRescheduleHomeCollection, type HomeCollection } from '../api';
import { SlotPicker } from './SlotPicker';

/** Cancel with the refund the policy gives (patients), or a chosen refund (admin). */
export function CancelDialog({
  booking: b,
  admin = false,
  open,
  onClose,
}: {
  booking: HomeCollection;
  admin?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const cancel = useCancelHomeCollection();
  const [reason, setReason] = useState('');
  const refundable = Math.max(0, b.paidAmount - b.refundedAmount);
  const [refund, setRefund] = useState(String(refundable));
  const choosesRefund = admin && refundable > 0;
  const { errors, validate } = useFieldErrors(
    z.object({
      reason: orEmpty(requiredReason),
      refund: choosesRefund ? rupeesUpTo(refundable, 0) : z.unknown(),
    }),
    { reason, refund },
  );

  return (
    <Modal open={open} onClose={onClose} title={`Cancel booking ${b.bookingNo}?`}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const data = validate();
          if (!data) return;
          cancel.mutate(
            {
              id: b.id,
              ...(data.reason && { reason: data.reason }),
              ...(choosesRefund && { refundAmount: data.refund as number }),
            },
            { onSuccess: onClose },
          );
        }}
      >
        {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}
        {!admin && b.paidAmount > 0 && (
          <Alert tone="info">
            {b.cancelRefund >= refundable
              ? `You will get a full refund of ${formatCurrency(b.cancelRefund)}.`
              : `You will get ${formatCurrency(b.cancelRefund)} back (a late cancellation fee applies).`}{' '}
            Refunds reach your account in 5–7 working days.
          </Alert>
        )}
        {b.technician && !admin && (
          <p className="text-sm text-slate-600">{b.technician.name} will be told the visit is off.</p>
        )}
        <TextAreaField
          label={admin ? 'Reason (optional, shown to the patient)' : 'Reason (optional)'}
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
        />
        {choosesRefund && (
          <TextField
            label="Refund amount (₹)"
            type="number"
            min={0}
            max={refundable}
            value={refund}
            onChange={(e) => setRefund(e.target.value)}
            error={errors.refund}
            hint={`Paid ${formatCurrency(b.paidAmount)}; policy refund ${formatCurrency(b.cancelRefund)}.`}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep booking
          </Button>
          <Button type="submit" variant="danger" isLoading={cancel.isPending}>
            Cancel booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Pick a new day and time. A booking moved after a failed visit or a lab rejection is a new visit. */
export function RescheduleDialog({
  booking: b,
  admin = false,
  maxDaysAhead,
  open,
  onClose,
}: {
  booking: HomeCollection;
  admin?: boolean;
  maxDaysAhead: number;
  open: boolean;
  onClose: () => void;
}) {
  const reschedule = useRescheduleHomeCollection();
  const [choice, setChoice] = useState({ date: '', slotStart: '' });
  const [reason, setReason] = useState('');

  return (
    <Modal open={open} onClose={onClose} title={`New time for ${b.bookingNo}`} size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!choice.date || !choice.slotStart) return;
          reschedule.mutate(
            { id: b.id, ...choice, ...(reason.trim() && { reason: reason.trim() }) },
            { onSuccess: onClose },
          );
        }}
      >
        {reschedule.isError && <Alert tone="error">{getErrorMessage(reschedule.error)}</Alert>}
        <SlotPicker
          {...(admin ? { branchId: b.branch.id } : { pincode: b.address?.pincode })}
          days={maxDaysAhead}
          date={choice.date}
          slotStart={choice.slotStart}
          onChange={setChoice}
        />
        {admin && (
          <TextField
            label="Reason (optional)"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={!choice.slotStart} isLoading={reschedule.isPending}>
            Confirm new time
          </Button>
        </div>
      </form>
    </Modal>
  );
}
