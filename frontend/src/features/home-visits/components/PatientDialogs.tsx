import { useState } from 'react';

import { Alert, Button, Modal, TextAreaField } from '@/components/ui';
import { DayCalendar } from '@/features/appointments';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';

import { useCancelHomeVisit, useHomeVisitConfig, useRescheduleHomeVisit, type HomeVisit } from '../api';
import { FEE_REASON_LABEL } from '../labels';
import { HomeSlotGrid } from './HomeSlotGrid';

/** Cancelling, with exactly what comes back and the one fee kept (if any), before confirming. */
export function CancelDialog({
  visit: v,
  open,
  onClose,
}: {
  visit: HomeVisit;
  open: boolean;
  onClose: () => void;
}) {
  const cancel = useCancelHomeVisit();
  const [reason, setReason] = useState('');
  const terms = v.terms;
  if (!terms) return null;
  return (
    <Modal open={open} onClose={onClose} title="Cancel this home visit?">
      <div className="space-y-4">
        {v.paid > 0 ? (
          <dl className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">You paid</dt>
              <dd className="tabular-nums">{formatCurrency(v.paid - v.refunded)}</dd>
            </div>
            {terms.cancelFee > 0 && terms.cancelFeeReason && (
              <div className="flex justify-between text-amber-800">
                <dt>{FEE_REASON_LABEL[terms.cancelFeeReason]} (kept)</dt>
                <dd className="tabular-nums">−{formatCurrency(terms.cancelFee)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold text-slate-900">
              <dt>Comes back to you</dt>
              <dd className="tabular-nums">{formatCurrency(terms.cancelRefund)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-slate-700">Nothing was paid, so nothing is charged.</p>
        )}
        {terms.cancelFee > 0 && (
          <p className="text-xs text-slate-600">
            Only this one fee is kept, never another on top.
            {terms.canReschedule && ' Picking a new time instead costs nothing.'}
          </p>
        )}
        <TextAreaField
          label="Reason (optional)"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            isLoading={cancel.isPending}
            onClick={() =>
              cancel.mutate(
                { id: v.id, ...(reason.trim() && { reason: reason.trim() }) },
                { onSuccess: onClose },
              )
            }
          >
            Cancel visit
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** A new home-visit time with the same doctor: free after a miss, otherwise within the limits. */
export function RescheduleDialog({
  visit: v,
  open,
  onClose,
}: {
  visit: HomeVisit;
  open: boolean;
  onClose: () => void;
}) {
  const move = useRescheduleHomeVisit();
  const config = useHomeVisitConfig();
  const [date, setDate] = useState(v.date >= hospitalToday() ? v.date : hospitalToday());
  const [time, setTime] = useState('');
  const last = v.terms?.rescheduleUntil ?? addDays(hospitalToday(), config.data?.maxDaysAhead ?? 14);
  return (
    <Modal open={open} onClose={onClose} title="Pick a new time" size="lg">
      <div className="space-y-4">
        {v.terms?.rescheduleFree ? (
          <Alert tone="info">
            Free of charge
            {v.terms.rescheduleUntil &&
              `: pick a day up to ${formatDate(v.terms.rescheduleUntil, { day: 'numeric', month: 'short' })}`}
            .
          </Alert>
        ) : (
          v.terms && (
            <p className="text-sm text-slate-600">
              Free. You can move a visit {v.terms.reschedulesLeft} more time
              {v.terms.reschedulesLeft === 1 ? '' : 's'}.
            </p>
          )
        )}
        <DayCalendar
          value={date}
          onChange={(d) => {
            setDate(d);
            setTime('');
          }}
          until={last}
        />
        <HomeSlotGrid doctorId={v.doctor.id} date={date} value={time} onChange={setTime} visitId={v.id} />
        {move.isError && <Alert tone="error">{getErrorMessage(move.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!time}
            isLoading={move.isPending}
            onClick={() => move.mutate({ id: v.id, date, time }, { onSuccess: onClose })}
          >
            Move visit
          </Button>
        </div>
      </div>
    </Modal>
  );
}
