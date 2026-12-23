import { useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, TextAreaField, TextField } from '@/components/ui';
import { DayCalendar, SlotGrid } from '@/features/appointments';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import { numberField, requiredReason } from '@/lib/schemas';
import type { Consultation } from '@/types/api';

import {
  useCancelConsultation,
  useDoctorUnavailable,
  useRescheduleConsultation,
  useTeleconsultSettings,
} from '../api';
import { cancelRefundText } from '../status';

type As = 'patient' | 'staff';

const percentSchema = z.object({
  percent: z
    .string()
    .min(1, 'Enter the share to refund (0 for none)')
    .transform(Number)
    .pipe(numberField('Enter a number').int('Whole numbers only').min(0).max(100)),
});
const unavailableSchema = z.object({ reason: requiredReason });

/** Cancel: the patient sees what the hospital policy refunds; staff choose the share (default all). */
export function CancelConsultModal({
  consultation: c,
  as,
  open,
  onClose,
}: {
  consultation: Consultation;
  as: As;
  open: boolean;
  onClose: () => void;
}) {
  const cancel = useCancelConsultation();
  const [reason, setReason] = useState('');
  const [percent, setPercent] = useState('100');
  const { errors, validate } = useFieldErrors(percentSchema, { percent });
  const paid = c.appointment.paymentStatus === 'paid';
  return (
    <Modal open={open} onClose={onClose} title="Cancel video consultation">
      <div className="space-y-4">
        <p className="text-sm text-slate-700">
          {c.doctor.name} ·{' '}
          {formatDate(c.startsAt, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </p>
        {as === 'patient' ? (
          <Alert tone="info">{cancelRefundText(c)}</Alert>
        ) : (
          paid && (
            <TextField
              label="Refund (% of the fee)"
              type="number"
              min={0}
              max={100}
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              error={errors.percent}
              hint="Refunded to the patient's original payment method."
            />
          )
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
            onClick={() => {
              const data = validate();
              if (!data) return;
              cancel.mutate(
                {
                  id: c.id,
                  ...(reason.trim() && { reason: reason.trim() }),
                  ...(as === 'staff' && paid && { refundPercent: data.percent }),
                },
                { onSuccess: onClose },
              );
            }}
          >
            Cancel consultation
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Move to another slot of the same doctor. Free after the doctor was unavailable. */
export function RescheduleConsultModal({
  consultation: c,
  open,
  onClose,
  maxReschedules,
  as,
}: {
  consultation: Consultation;
  open: boolean;
  onClose: () => void;
  maxReschedules?: number;
  as: As;
}) {
  const move = useRescheduleConsultation();
  const settings = useTeleconsultSettings();
  // Staff may agree a closer time with the patient.
  const noticeMinutes = as === 'patient' ? settings.data?.minNoticeMinutes : undefined;
  const [date, setDate] = useState(hospitalToday());
  const [time, setTime] = useState('');
  const used = c.appointment.rescheduleCount ?? 0;
  return (
    <Modal open={open} onClose={onClose} title="Pick a new time" size="lg">
      <div className="space-y-4">
        {c.freeReschedule ? (
          <Alert tone="info">This change is free and doesn't count towards your reschedule limit.</Alert>
        ) : (
          as === 'patient' &&
          maxReschedules !== undefined && (
            <p className="text-sm text-slate-600">
              You can reschedule {maxReschedules} time{maxReschedules === 1 ? '' : 's'} in all ({used} used).
            </p>
          )
        )}
        <DayCalendar
          value={date}
          onChange={(d) => {
            setDate(d);
            setTime('');
          }}
        />
        <SlotGrid
          doctorId={c.doctor.id}
          date={date}
          value={time}
          onChange={setTime}
          noticeMinutes={noticeMinutes}
        />
        {move.isError && <Alert tone="error">{getErrorMessage(move.error)}</Alert>}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          {time && (
            <p className="mr-auto text-sm text-slate-700">
              {formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
              {formatTimeOfDay(time)}
            </p>
          )}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={!time}
            isLoading={move.isPending}
            onClick={() => move.mutate({ id: c.id, date, time }, { onSuccess: onClose })}
          >
            Move consultation
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** The doctor (or staff for them) can't take it: the patient is offered a free move or a full refund. */
export function DoctorUnavailableModal({
  consultation: c,
  open,
  onClose,
}: {
  consultation: Consultation;
  open: boolean;
  onClose: () => void;
}) {
  const mark = useDoctorUnavailable();
  const [reason, setReason] = useState('');
  const { errors, validate } = useFieldErrors(unavailableSchema, { reason });
  return (
    <Modal open={open} onClose={onClose} title="Doctor unavailable">
      <div className="space-y-4">
        <p className="text-sm text-slate-700">
          {c.patient?.name ?? 'The patient'} will be told right away and offered a free new time or a full
          refund.
        </p>
        <TextAreaField
          label="Reason (shown to the patient)"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Called away for an emergency"
          error={errors.reason}
        />
        {mark.isError && <Alert tone="error">{getErrorMessage(mark.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant="danger"
            isLoading={mark.isPending}
            onClick={() => {
              const data = validate();
              if (data) mark.mutate({ id: c.id, ...data }, { onSuccess: onClose });
            }}
          >
            Mark unavailable
          </Button>
        </div>
      </div>
    </Modal>
  );
}
