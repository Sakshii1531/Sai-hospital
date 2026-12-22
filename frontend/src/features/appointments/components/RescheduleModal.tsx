import { ArrowRight, CalendarClock } from 'lucide-react';
import { useState } from 'react';

import { Alert, Button, Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { useRescheduleAppointment } from '../api';
import { DayCalendar, SlotGrid } from './SlotPicker';

const when = (date: string, time: string) =>
  `${formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${formatTimeOfDay(time)}`;

/**
 * Pick a new date and time with the same doctor. Fee and payment stay as they are.
 * `asStaff`: the front desk, which has no limit on how often a visit is moved.
 */
export function RescheduleModal({
  appointment: a,
  onClose,
  onDone,
  asStaff = false,
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onDone?: (updated: Appointment) => void;
  asStaff?: boolean;
}) {
  return (
    <Modal
      open={a !== null}
      onClose={onClose}
      title={a?.status === 'missed' ? 'Pick a new time' : 'Reschedule appointment'}
    >
      {/* Keyed so each appointment starts fresh. */}
      {a && <RescheduleForm key={a.id} appointment={a} onClose={onClose} onDone={onDone} asStaff={asStaff} />}
    </Modal>
  );
}

function RescheduleForm({
  appointment: a,
  onClose,
  onDone,
  asStaff,
}: {
  appointment: Appointment;
  onClose: () => void;
  onDone?: (updated: Appointment) => void;
  asStaff: boolean;
}) {
  const today = hospitalToday();
  const [date, setDate] = useState(a.date < today ? today : a.date);
  const [time, setTime] = useState('');
  const reschedule = useRescheduleAppointment();
  const movesLeft = 2 - a.rescheduleCount;
  const missed = a.status === 'missed';
  // A missed booking (or one given a new time after missing) is valid until a set day.
  const lastDay = a.validUntil;
  const lastDayText =
    lastDay &&
    (lastDay === today ? 'today' : formatDate(lastDay, { weekday: 'short', day: 'numeric', month: 'short' }));

  const confirm = () =>
    reschedule.mutate(
      { id: a.id, date, time },
      {
        onSuccess: (updated) => {
          onDone?.(updated);
          onClose();
        },
      },
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm ring-1 ring-slate-200/70">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-slate-200">
          <CalendarClock className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">
            {asStaff ? `${a.patient.name} · ` : ''}
            {a.doctor.name}
          </p>
          <p className="text-slate-500">
            {missed ? 'Missed' : 'Now'}: {when(a.date, a.time)}
            {time && (
              <>
                {' '}
                <ArrowRight className="inline size-3.5" aria-hidden="true" />{' '}
                <span className="font-medium text-brand-700">{when(date, time)}</span>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">New date</p>
        <DayCalendar
          value={date}
          until={asStaff ? undefined : lastDay}
          onChange={(d) => {
            setDate(d);
            setTime('');
          }}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-700">New time</p>
        <SlotGrid doctorId={a.doctor.id} date={date} value={time} onChange={setTime} />
      </div>

      {missed || lastDay ? (
        <p className="text-xs text-slate-500">
          Same doctor, no extra charge
          {a.paymentStatus === 'paid' ? '; the payment carries over' : ''}.{' '}
          {asStaff
            ? lastDay && `The booking is valid till ${lastDayText}; staff can pick a later day.`
            : lastDay && `Your booking is valid till ${lastDayText}, so pick a day up to then.`}
        </p>
      ) : (
        <p className="text-xs text-slate-500">
          Same doctor and fee
          {a.paymentStatus === 'paid' ? '; your payment carries over' : ''}.
          {!asStaff &&
            (movesLeft === 1
              ? ' This is the last time you can move this visit yourself.'
              : ` You can move a visit up to 2 times.`)}
        </p>
      )}

      {reschedule.isError && <Alert tone="error">{getErrorMessage(reschedule.error)}</Alert>}

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Keep current time
        </Button>
        <Button disabled={!time} isLoading={reschedule.isPending} onClick={confirm}>
          Confirm new time
        </Button>
      </div>
    </div>
  );
}
