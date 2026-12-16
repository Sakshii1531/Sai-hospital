import { Car, CheckCircle2, ClipboardPen, House, Route, UserX, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert, Button, Modal, TextAreaField, TextField } from '@/components/ui';
import {
  FinishVisitDialog,
  PrescriptionModal,
  useAppointment,
  WritePrescriptionDialog,
} from '@/features/appointments';
import { usePermissions } from '@/features/auth';
import { useMyDoctor } from '@/features/teleconsult';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatMoment } from '@/lib/format';

import {
  useCancelHomeVisit,
  useCompleteHomeVisit,
  useConfirmHomeVisit,
  useHomeVisitMissed,
  useHomeVisitOnTheWay,
  useHomeVisitReached,
  homeVisitKeys,
  type HomeVisit,
} from '../api';
import { RescheduleDialog } from './PatientDialogs';

type Dialog =
  'confirm' | 'reached' | 'finish' | 'missed' | 'cancel' | 'reschedule' | 'write' | 'prescription';

/**
 * What the hospital (confirm, cancel, move) and the visit's doctor (on the way, at the door with
 * the code, done, not home) can do next. Marking done is the clinic visit's own dialog: notes and
 * prescription, then done.
 */
export function StaffActions({ visit: v, compact = false }: { visit: HomeVisit; compact?: boolean }) {
  const [dialog, setDialog] = useState<Dialog>();
  const { canAny } = usePermissions();
  const myDoctor = useMyDoctor({ enabled: canAny('teleconsult.conduct') }).data?.doctor;
  const isDoctor = myDoctor?.id === v.doctor.id;
  const onTheWay = useHomeVisitOnTheWay();
  const complete = useCompleteHomeVisit();
  const a = v.actions;
  if (!a) return null;
  const size = compact ? 'sm' : 'md';
  const close = () => setDialog(undefined);
  const error = onTheWay.error ?? complete.error;
  // Within the edit window after it is done, its doctor can still amend the prescription.
  // Done: its doctor writes or changes the prescription within the clinic visit's edit window
  // (the server decides); staff can read what was written.
  const canPrescribe = a.prescribe && v.status === 'completed';
  const canRead = v.status === 'completed' && v.hasPrescription;

  return (
    <div className={cn('flex flex-wrap items-center gap-2', compact && 'gap-1.5')}>
      {a.confirm && (
        <Button size={size} onClick={() => setDialog('confirm')}>
          <Route className="size-4" aria-hidden="true" />
          Confirm route
        </Button>
      )}
      {a.onTheWay && (
        <Button size={size} isLoading={onTheWay.isPending} onClick={() => onTheWay.mutate({ id: v.id })}>
          <Car className="size-4" aria-hidden="true" />
          On the way
        </Button>
      )}
      {a.reached && (
        <Button
          size={size}
          variant={a.onTheWay ? 'secondary' : 'primary'}
          onClick={() => setDialog('reached')}
        >
          <House className="size-4" aria-hidden="true" />
          Reached: enter code
        </Button>
      )}
      {a.complete &&
        (isDoctor ? (
          <Button size={size} onClick={() => setDialog('finish')}>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Prescribe & mark done
          </Button>
        ) : (
          <Button size={size} isLoading={complete.isPending} onClick={() => complete.mutate({ id: v.id })}>
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Mark done
          </Button>
        ))}
      {canPrescribe && (
        <Button size={size} onClick={() => setDialog('write')}>
          <ClipboardPen className="size-4" aria-hidden="true" />
          {v.hasPrescription ? 'Edit prescription' : 'Write prescription'}
        </Button>
      )}
      {canRead && (
        <Button size={size} variant="secondary" onClick={() => setDialog('prescription')}>
          <ClipboardPen className="size-4" aria-hidden="true" />
          View prescription
        </Button>
      )}
      {!compact && canPrescribe && v.prescriptionEditableUntil && (
        <span className="text-xs text-slate-500">
          Can be changed until {formatMoment(v.prescriptionEditableUntil)}
        </span>
      )}
      {a.missed && (
        <Button size={size} variant="secondary" onClick={() => setDialog('missed')}>
          <UserX className="size-4" aria-hidden="true" />
          Missed
        </Button>
      )}
      {a.reschedule && (
        <Button size={size} variant="ghost" onClick={() => setDialog('reschedule')}>
          Move
        </Button>
      )}
      {a.cancel && (
        <Button size={size} variant="ghost" onClick={() => setDialog('cancel')}>
          <XCircle className="size-4" aria-hidden="true" />
          Cancel
        </Button>
      )}
      {error && <p className="w-full text-sm text-red-700">{getErrorMessage(error)}</p>}

      {dialog === 'confirm' && <ConfirmDialog visit={v} onClose={close} />}
      {dialog === 'reached' && <ReachedDialog visit={v} onClose={close} />}
      {dialog === 'missed' && <MissedDialog visit={v} onClose={close} />}
      {dialog === 'cancel' && <StaffCancelDialog visit={v} onClose={close} />}
      {dialog === 'reschedule' && <RescheduleDialog visit={v} open onClose={close} />}
      {(dialog === 'finish' || dialog === 'write' || dialog === 'prescription') && (
        <VisitDialogs appointmentId={v.appointmentId} kind={dialog} onClose={close} />
      )}
    </div>
  );
}

/** The clinic visit's own dialogs, on the home visit's appointment. */
function VisitDialogs({
  appointmentId,
  kind,
  onClose,
}: {
  appointmentId: string;
  kind: 'finish' | 'write' | 'prescription';
  onClose: () => void;
}) {
  const appointment = useAppointment(appointmentId);
  const queryClient = useQueryClient();
  if (kind === 'prescription')
    return <PrescriptionModal appointmentId={appointmentId} bookTests={false} onClose={onClose} />;
  if (!appointment.data) return null;
  if (kind === 'write')
    return (
      <WritePrescriptionDialog
        appointment={appointment.data}
        // The queue shows whether one is written yet.
        onSaved={() => void queryClient.invalidateQueries({ queryKey: homeVisitKeys.all })}
        onClose={onClose}
      />
    );
  return <FinishVisitDialog appointment={appointment.data} onFinished={onClose} onClose={onClose} />;
}

function ConfirmDialog({ visit: v, onClose }: { visit: HomeVisit; onClose: () => void }) {
  const confirm = useConfirmHomeVisit();
  const [routeNote, setRouteNote] = useState(v.routeNote ?? '');
  return (
    <Modal open onClose={onClose} title={`Confirm ${v.visitNo}`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">{v.fullAddress}</p>
        <a
          href={v.mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="text-sm font-medium text-brand-700 hover:underline"
        >
          Check the route in Google Maps
        </a>
        <TextAreaField
          label="Route / note for the doctor (optional)"
          rows={2}
          maxLength={500}
          value={routeNote}
          onChange={(e) => setRouteNote(e.target.value)}
          placeholder="Via North Main Road; gate 2; lift to 4th floor…"
        />
        {confirm.isError && <Alert tone="error">{getErrorMessage(confirm.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            isLoading={confirm.isPending}
            onClick={() =>
              confirm.mutate(
                { id: v.id, ...(routeNote.trim() && { routeNote: routeNote.trim() }) },
                { onSuccess: onClose },
              )
            }
          >
            Confirm visit
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ReachedDialog({ visit: v, onClose }: { visit: HomeVisit; onClose: () => void }) {
  const reached = useHomeVisitReached();
  const { can } = usePermissions();
  const [code, setCode] = useState('');
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState('');
  const send = () =>
    reached.mutate(override ? { id: v.id, overrideReason: reason.trim() } : { id: v.id, code }, {
      onSuccess: onClose,
    });
  return (
    <Modal open onClose={onClose} title="At the door">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {!override ? (
          <TextField
            label="The patient's 4-digit visit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            hint="Ask the patient to read it out from their app or message."
            className="text-center font-mono text-2xl tracking-[0.5em]"
          />
        ) : (
          <TextAreaField
            label="Why the doctor goes in without the code"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Patient's phone lost; identity checked on a call with the hospital…"
          />
        )}
        {can('home_visits.manage') && (
          <button
            type="button"
            className="text-xs font-medium text-brand-700 hover:underline"
            onClick={() => setOverride((o) => !o)}
          >
            {override ? 'Use the code instead' : 'The patient has no code: let the doctor in'}
          </button>
        )}
        {reached.isError && <Alert tone="error">{getErrorMessage(reached.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            type="submit"
            isLoading={reached.isPending}
            disabled={override ? reason.trim().length < 5 : code.length !== 4}
          >
            Verify and start
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const MISS_OPTIONS = [
  {
    by: 'patient' as const,
    label: 'Patient not at home',
    hint: 'The doctor went but could not see the patient. The missed-visit fee applies; the rest stays as credit.',
  },
  {
    by: 'hospital' as const,
    label: "Can't make it (our side)",
    hint: 'The doctor cannot come, or the schedule changed. The patient gets a free new time or a full refund.',
  },
];

function MissedDialog({ visit: v, onClose }: { visit: HomeVisit; onClose: () => void }) {
  const missed = useHomeVisitMissed();
  const [by, setBy] = useState<'patient' | 'hospital'>(v.status === 'on_the_way' ? 'patient' : 'hospital');
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title={`${v.visitNo}: the visit can't go ahead`}>
      <div className="space-y-3">
        <div className="grid gap-2" role="radiogroup" aria-label="Whose side">
          {MISS_OPTIONS.map((o) => (
            <button
              key={o.by}
              type="button"
              role="radio"
              aria-checked={by === o.by}
              onClick={() => setBy(o.by)}
              className={cn(
                'rounded-lg border p-3 text-left text-sm',
                by === o.by
                  ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600'
                  : 'border-slate-200 hover:border-brand-300',
              )}
            >
              <span className="font-semibold text-slate-900">{o.label}</span>
              <span className="block text-xs text-slate-600">{o.hint}</span>
            </button>
          ))}
        </div>
        <TextAreaField
          label="What happened"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={
            by === 'patient' ? 'Nobody answered the door or the phone…' : 'Doctor called to an emergency…'
          }
        />
        {missed.isError && <Alert tone="error">{getErrorMessage(missed.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={reason.trim().length < 3}
            isLoading={missed.isPending}
            onClick={() => missed.mutate({ id: v.id, by, reason: reason.trim() }, { onSuccess: onClose })}
          >
            Mark missed
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function StaffCancelDialog({ visit: v, onClose }: { visit: HomeVisit; onClose: () => void }) {
  const cancel = useCancelHomeVisit();
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title={`Cancel ${v.visitNo}?`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          The hospital is calling it off, so everything the patient paid goes back, the home-visit fee
          included.
        </p>
        <TextAreaField
          label="Reason (told to the patient)"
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
            Cancel and refund
          </Button>
        </div>
      </div>
    </Modal>
  );
}
