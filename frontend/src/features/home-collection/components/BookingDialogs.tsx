import { useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, TextAreaField, TextField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import { orEmpty, requiredReason, rupeesUpTo } from '@/lib/schemas';

import {
  useCancelHomeCollection,
  useRescheduleHomeCollection,
  useVisitLabInstead,
  type HomeCollection,
} from '../api';
import { SlotPicker } from './SlotPicker';

const FEE_LABEL = {
  missed_visit: 'Missed-visit fee (the home visit)',
  late_cancellation: 'Late-cancellation fee',
} as const;

/** Exactly what cancelling keeps and gives back, before the patient confirms. Never more than one fee. */
function CancelBreakdown({ booking: b, refundable }: { booking: HomeCollection; refundable: number }) {
  const fee = b.cancelFee ?? 0;
  return (
    <div className="rounded-lg border border-slate-200 text-sm">
      <dl className="divide-y divide-slate-100">
        <div className="flex justify-between gap-3 px-3 py-2">
          <dt className="text-slate-600">Paid{b.refundedAmount > 0 ? ' (after earlier refunds)' : ''}</dt>
          <dd className="tabular-nums text-slate-900">{formatCurrency(refundable)}</dd>
        </div>
        {fee > 0 && b.cancelFeeReason && (
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="text-slate-600">{FEE_LABEL[b.cancelFeeReason]}</dt>
            <dd className="tabular-nums text-red-700">− {formatCurrency(fee)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3 bg-slate-50 px-3 py-2 font-semibold">
          <dt className="text-slate-900">You get back</dt>
          <dd className="tabular-nums text-emerald-700">{formatCurrency(b.cancelRefund)}</dd>
        </div>
      </dl>
      <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
        {fee === 0
          ? 'Full refund. '
          : b.cancelFeeReason === 'missed_visit'
            ? 'Only the home visit is charged, as the technician came; every test is refunded. '
            : 'Only the late-cancellation fee is kept; nothing else is charged. '}
        Refunds reach your account in 5–7 working days.
      </p>
    </div>
  );
}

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
        {!admin && refundable > 0 && <CancelBreakdown booking={b} refundable={refundable} />}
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

/**
 * After a missed home collection: give the sample at the hospital lab instead, on a day up to
 * the booking's last valid day. Paid tests cost nothing more; the home visit is closed.
 */
export function VisitLabDialog({
  booking: b,
  open,
  onClose,
  onDone,
}: {
  booking: HomeCollection;
  open: boolean;
  onClose: () => void;
  onDone?: (moved: HomeCollection) => void;
}) {
  const visitLab = useVisitLabInstead();
  const today = hospitalToday();
  const lastDay = b.labVisitUntil ?? today;
  const [date, setDate] = useState(today);
  const inRange = date >= today && date <= lastDay;

  return (
    <Modal open={open} onClose={onClose} title="Visit the hospital lab instead">
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!inRange) return;
          visitLab.mutate(
            { id: b.id, date },
            {
              onSuccess: (moved) => {
                onClose();
                onDone?.(moved);
              },
            },
          );
        }}
      >
        {visitLab.isError && <Alert tone="error">{getErrorMessage(visitLab.error)}</Alert>}
        <p className="text-sm text-slate-600">
          Come to the hospital lab any time in lab hours on the day you pick, up to{' '}
          <strong className="font-medium text-slate-900">
            {formatDate(lastDay, { weekday: 'short', day: 'numeric', month: 'short' })}
          </strong>
          . Show your booking at reception and you'll join the lab queue.
        </p>
        <Alert tone="info">
          {b.paymentStatus === 'paid'
            ? 'Your tests are already paid for: there is nothing more to pay at the lab.'
            : `Pay ${formatCurrency(b.pricing.subtotal - b.pricing.discount)} for the tests at the hospital. No home visit charge applies.`}{' '}
          {b.labVisitRefund
            ? `As we couldn't take your sample, the ${formatCurrency(b.labVisitRefund)} home-visit fee is refunded to you.`
            : ''}{' '}
          This home visit will be closed.
        </Alert>
        <TextField
          label="Day of your visit"
          type="date"
          min={today}
          max={lastDay}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          error={inRange ? undefined : 'Pick a day within the dates shown'}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={visitLab.isPending}>
            Not now
          </Button>
          <Button type="submit" isLoading={visitLab.isPending} disabled={!inRange}>
            Book lab visit
          </Button>
        </div>
      </form>
    </Modal>
  );
}
