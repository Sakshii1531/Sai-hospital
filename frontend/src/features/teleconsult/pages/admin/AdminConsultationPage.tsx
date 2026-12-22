import { ArrowLeft, CalendarClock, CheckCircle2, PhoneOff, RotateCcw, Video, XCircle } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Modal, Panel, TextAreaField } from '@/components/ui';
import { feeReason } from '@/features/appointments';
import { usePermissions } from '@/features/auth';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Consultation } from '@/types/api';

import {
  teleconsultApi,
  useCompleteConsultation,
  useConfirmRefund,
  useConsultation,
  useMyDoctor,
  usePatientHistory,
  usePrescription,
  useRetryRefund,
} from '../../api';
import { ActivityPanel } from '../../components/ActivityPanel';
import { AttachmentsPanel } from '../../components/AttachmentsPanel';
import {
  CancelConsultModal,
  DoctorUnavailableModal,
  RescheduleConsultModal,
} from '../../components/ConsultationModals';
import { ConsultationStatusBadge } from '../../components/ConsultationStatusBadge';
import { PrescriptionForm } from '../../components/PrescriptionForm';
import { PrescriptionView } from '../../components/PrescriptionView';
import { RoomScreen } from '../../components/RoomScreen';
import {
  canEditPrescription,
  PAYMENT_STATE_LABEL,
  PRESCRIPTION_EDIT_HOURS,
  refundLabel,
  startsInLabel,
} from '../../status';

type ModalKind = 'cancel' | 'reschedule' | 'unavailable' | 'complete' | null;

export function AdminConsultationPage() {
  const { id = '' } = useParams();
  const [inRoom, setInRoom] = useState(false);
  // In the call the room polls on its own; the page refreshes less.
  const query = useConsultation(id, { refetchInterval: inRoom ? 30_000 : 10_000 });
  return (
    <div className="space-y-4">
      <Link
        to="/admin/consultations"
        className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Video consultations
      </Link>
      <QueryState query={query}>
        {(c) => <Detail consultation={c} inRoom={inRoom} setInRoom={setInRoom} />}
      </QueryState>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

function Detail({
  consultation: c,
  inRoom,
  setInRoom,
}: {
  consultation: Consultation;
  inRoom: boolean;
  setInRoom: (v: boolean) => void;
}) {
  const { can } = usePermissions();
  const conduct = can('teleconsult.conduct');
  const manage = can('teleconsult.manage');
  const myDoctor = useMyDoctor({ enabled: conduct });
  const isDoctor = conduct && myDoctor.data?.doctor?.id === c.doctor.id;
  const [modal, setModal] = useState<ModalKind>(null);
  const close = () => setModal(null);
  const retry = useRetryRefund();
  const confirmRefund = useConfirmRefund();
  const open = c.status === 'scheduled' || c.status === 'waiting' || c.status === 'in_progress';
  const leaveRoom = useCallback(() => setInRoom(false), [setInRoom]);
  const refund = refundLabel(c.refund);

  return (
    <>
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">{c.patient?.name}</h1>
            <p className="text-sm text-slate-600">
              {formatDate(c.startsAt, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              · {c.doctor.name} · {startsInLabel(c.startsAt)}
            </p>
          </div>
          <ConsultationStatusBadge consultation={c} />
        </div>
        {conduct && myDoctor.data && !isDoctor && open && (
          <Alert tone="info" className="mt-3" title="You can't start this consultation from this account">
            {myDoctor.data.doctor
              ? `Your account is linked to ${myDoctor.data.doctor.name}; this consultation is with ${c.doctor.name}.`
              : `Your account isn't linked to a doctor yet. An administrator can link it in Doctors → ${c.doctor.name} → Edit → "Admin panel account".`}
          </Alert>
        )}
        {isDoctor && open && !c.canJoin && c.joinBlockedReason && (
          <p className="mt-3 text-sm text-slate-600">{c.joinBlockedReason}</p>
        )}
        {c.status === 'waiting' && (
          <Alert tone="info" className="mt-3" title="The patient is in the waiting room">
            {isDoctor ? 'Start the consultation when you are ready.' : 'The doctor has been notified.'}
          </Alert>
        )}
        {c.unavailableReason && c.status === 'doctor_unavailable' && (
          <p className="mt-2 text-sm text-slate-600">Doctor unavailable: {c.unavailableReason}</p>
        )}
        {c.cancelReason && (
          <p className="mt-2 text-sm text-slate-600">
            Cancelled ({c.cancelledBy}): {c.cancelReason}
          </p>
        )}
        {refund && (
          <p className="mt-2 text-sm text-slate-700">
            {refund}
            {c.refund?.status === 'failed' && c.refund.error && (
              <span className="text-red-600"> · {c.refund.error}</span>
            )}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {isDoctor && open && !inRoom && (
            <Button disabled={!c.canJoin} onClick={() => setInRoom(true)} title={c.joinBlockedReason}>
              <Video className="size-4" aria-hidden="true" />
              {c.status === 'in_progress' ? 'Rejoin call' : 'Start consultation'}
            </Button>
          )}
          {isDoctor && c.status === 'in_progress' && (
            <Button variant="secondary" onClick={() => setModal('complete')}>
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Mark completed
            </Button>
          )}
          {(isDoctor || manage) && (c.status === 'scheduled' || c.status === 'waiting') && (
            <Button variant="ghost" onClick={() => setModal('unavailable')}>
              <PhoneOff className="size-4" aria-hidden="true" />
              Doctor unavailable
            </Button>
          )}
          {manage && c.canReschedule && (
            <Button variant="ghost" onClick={() => setModal('reschedule')}>
              <CalendarClock className="size-4" aria-hidden="true" />
              Reschedule
            </Button>
          )}
          {manage && c.canCancel && (
            <Button variant="ghost" onClick={() => setModal('cancel')}>
              <XCircle className="size-4" aria-hidden="true" />
              Cancel
            </Button>
          )}
          {manage && c.refund?.status === 'failed' && (
            <Button
              variant="secondary"
              isLoading={retry.isPending}
              onClick={() => retry.mutate({ id: c.id })}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Retry refund
            </Button>
          )}
          {manage && c.refund?.status === 'manual' && (
            <Button
              variant="secondary"
              isLoading={confirmRefund.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Confirm that ${formatCurrency(c.refund!.amount)} was handed back to the patient?`,
                  )
                )
                  confirmRefund.mutate({ id: c.id });
              }}
            >
              Confirm refund paid
            </Button>
          )}
        </div>
        {(retry.error ?? confirmRefund.error) && (
          <Alert tone="error" className="mt-3">
            {getErrorMessage(retry.error ?? confirmRefund.error)}
          </Alert>
        )}
      </div>

      <div className={inRoom ? 'grid gap-4 xl:grid-cols-[3fr_2fr]' : 'grid gap-4 lg:grid-cols-2'}>
        {inRoom && (
          <div className="xl:sticky xl:top-4 xl:self-start">
            <RoomScreen
              consultationId={c.id}
              role="doctor"
              peerName={c.patient?.name ?? 'The patient'}
              onLeft={leaveRoom}
              extraControls={
                c.status === 'in_progress' && (
                  <Button variant="secondary" onClick={() => setModal('complete')}>
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Complete
                  </Button>
                )
              }
            />
          </div>
        )}
        <div className="space-y-4">
          <PatientPanel consultation={c} />
          <PrescriptionPanel consultation={c} isDoctor={isDoctor} />
          <Panel title="Previous prescriptions & reports">
            <div className="py-2">
              <AttachmentsPanel consultation={c} editable={false} />
            </div>
          </Panel>
          <HistoryPanel consultation={c} />
          <ActivityPanel consultation={c} />
        </div>
      </div>

      <CompleteModal consultation={c} open={modal === 'complete'} onClose={close} onDone={leaveRoom} />
      <DoctorUnavailableModal consultation={c} open={modal === 'unavailable'} onClose={close} />
      <CancelConsultModal consultation={c} as="staff" open={modal === 'cancel'} onClose={close} />
      <RescheduleConsultModal consultation={c} as="staff" open={modal === 'reschedule'} onClose={close} />
    </>
  );
}

function PatientPanel({ consultation: c }: { consultation: Consultation }) {
  const p = c.patient;
  return (
    <Panel title="Patient">
      <dl className="divide-y divide-slate-100">
        <Row label="Name">
          {p?.name}
          {p?.relation && (
            <span className="text-slate-500">
              {' '}
              ({p.relation} of {p.accountHolder})
            </span>
          )}
        </Row>
        {p?.gender && <Row label="Gender">{p.gender}</Row>}
        {p?.dateOfBirth && (
          <Row label="Date of birth">
            {formatDate(p.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })}
          </Row>
        )}
        {p?.bloodGroup && <Row label="Blood group">{p.bloodGroup}</Row>}
        {p?.phone && <Row label="Phone">{p.phone}</Row>}
        {c.appointment.intake && (
          <>
            <Row label="Father's name">{c.appointment.intake.fatherName}</Row>
            <Row label="Age">{c.appointment.intake.age} years</Row>
            <Row label="Contact no.">{c.appointment.intake.phone}</Row>
            <Row label="Address">{c.appointment.intake.address}</Row>
          </>
        )}
        <Row label="Symptoms">
          <span className="whitespace-pre-line">{c.symptoms}</span>
        </Row>
        {c.concerns && (
          <Row label="Other concerns">
            <span className="whitespace-pre-line">{c.concerns}</span>
          </Row>
        )}
        <Row label="Fee">
          {formatCurrency(c.appointment.fee)} · {PAYMENT_STATE_LABEL[c.paymentState]}
          {/* Why it is free or cheaper: a follow-up, or the patient's membership. */}
          {feeReason(c.appointment) && (
            <span className="block text-xs text-emerald-700">{feeReason(c.appointment)}</span>
          )}
        </Row>
        {c.doctorNotes && (
          <Row label="Doctor's notes">
            <span className="whitespace-pre-line">{c.doctorNotes}</span>
          </Row>
        )}
      </dl>
    </Panel>
  );
}

function PrescriptionPanel({ consultation: c, isDoctor }: { consultation: Consultation; isDoctor: boolean }) {
  const prescription = usePrescription(c.id, { enabled: c.hasPrescription });
  const editable = isDoctor && canEditPrescription(c);
  const [editing, setEditing] = useState(false);
  if (!c.hasPrescription && !editable) return null;

  return (
    <Panel
      title="Prescription"
      action={
        editable &&
        c.hasPrescription &&
        !editing && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )
      }
    >
      <div className="py-2">
        {!c.hasPrescription ? (
          <PrescriptionForm consultationId={c.id} symptoms={c.symptoms} branchId={c.appointment.branch.id} />
        ) : (
          <QueryState query={prescription}>
            {(p) =>
              editing ? (
                <PrescriptionForm
                  consultationId={c.id}
                  saved={p}
                  symptoms={c.symptoms}
                  branchId={c.appointment.branch.id}
                  onSaved={() => setEditing(false)}
                />
              ) : (
                <PrescriptionView
                  prescription={p}
                  onDownload={() => teleconsultApi.downloadPrescription(c.id)}
                  onView={() => teleconsultApi.viewPrescription(c.id)}
                />
              )
            }
          </QueryState>
        )}
      </div>
    </Panel>
  );
}

function HistoryPanel({ consultation: c }: { consultation: Consultation }) {
  const history = usePatientHistory(c.id);
  return (
    <Panel title="Earlier consultations">
      <div className="py-2">
        <QueryState query={history}>
          {({ items }) =>
            items.length === 0 ? (
              <p className="text-sm text-slate-500">None.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {items.map((h) => (
                  <li key={h.consultationId}>
                    <Link
                      to={`/admin/consultations/${h.consultationId}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {formatDate(h.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </Link>{' '}
                    <span className="text-slate-500">· {h.doctor.name}</span>
                    <p className="text-slate-700">{h.diagnosis ?? h.symptoms}</p>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </div>
    </Panel>
  );
}

function CompleteModal({
  consultation: c,
  open,
  onClose,
  onDone,
}: {
  consultation: Consultation;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const complete = useCompleteConsultation();
  const [notes, setNotes] = useState('');
  // No prescription yet: the form opens first. The doctor can still finish without one.
  const [withoutPrescription, setWithoutPrescription] = useState(false);
  const close = () => {
    setWithoutPrescription(false);
    onClose();
  };

  if (open && !c.hasPrescription && !withoutPrescription)
    return (
      <Modal open onClose={close} title="Write the prescription" size="lg">
        <div className="space-y-4">
          <Alert tone="info">
            No prescription yet. Write it now: the patient gets it with the PDF and one-tap lab test booking.
          </Alert>
          {/* Once saved, the consultation has one and this turns into the completion step. */}
          <PrescriptionForm consultationId={c.id} symptoms={c.symptoms} branchId={c.appointment.branch.id} />
          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Button variant="ghost" onClick={() => setWithoutPrescription(true)}>
              Complete without prescription
            </Button>
          </div>
        </div>
      </Modal>
    );

  return (
    <Modal open={open} onClose={close} title="Complete the consultation">
      <div className="space-y-4">
        {!c.hasPrescription && (
          <Alert tone="info">
            No prescription yet. You can still add one for up to {PRESCRIPTION_EDIT_HOURS} hours after
            completing.
          </Alert>
        )}
        <TextAreaField
          label="Private notes (not shown to the patient)"
          rows={3}
          maxLength={4000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        {complete.isError && <Alert tone="error">{getErrorMessage(complete.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Back
          </Button>
          <Button
            isLoading={complete.isPending}
            onClick={() =>
              complete.mutate(
                { id: c.id, ...(notes.trim() && { notes: notes.trim() }) },
                {
                  onSuccess: () => {
                    close();
                    onDone();
                  },
                },
              )
            }
          >
            Mark completed
          </Button>
        </div>
      </div>
    </Modal>
  );
}
