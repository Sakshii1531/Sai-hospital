import { ArrowLeft, CalendarClock, CreditCard, Video, XCircle } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Panel } from '@/components/ui';
import { usePayOnline } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Consultation } from '@/types/api';

import { useConsultation, usePrescription, useTeleconsultSettings } from '../api';
import { ActivityPanel } from '../components/ActivityPanel';
import { AttachmentsPanel } from '../components/AttachmentsPanel';
import { CancelConsultModal, RescheduleConsultModal } from '../components/ConsultationModals';
import { ConsultationStatusBadge } from '../components/ConsultationStatusBadge';
import { PrescriptionView } from '../components/PrescriptionView';
import { consultationDisplay, holdCountdown, refundLabel, startsInLabel } from '../status';

const EDITABLE_FILES = new Set<Consultation['status']>([
  'awaiting_payment',
  'scheduled',
  'waiting',
  'in_progress',
  'doctor_unavailable',
]);

/** Re-renders every `ms` (countdowns). */
function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** A patient's video consultation: pay, upload documents, join, and afterwards the prescription. */
export function ConsultationDetailPage() {
  const { id = '' } = useParams();
  const query = useConsultation(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/my-consultations" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Video consultations
      </Link>
      <QueryState query={query}>{(c) => <Detail consultation={c} />}</QueryState>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function Detail({ consultation: c }: { consultation: Consultation }) {
  const navigate = useNavigate();
  const justBooked = (useLocation().state as { booked?: boolean } | null)?.booked;
  const now = useNow(1000);
  const settings = useTeleconsultSettings();
  const pay = usePayOnline();
  const prescription = usePrescription(c.id, { enabled: c.hasPrescription });
  const [modal, setModal] = useState<'cancel' | 'reschedule' | null>(null);
  const hold = c.status === 'awaiting_payment' ? holdCountdown(c.holdExpiresAt, now) : null;
  const refund = refundLabel(c.refund);
  const info = consultationDisplay(c);

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Video consultation with {c.doctor.name}</h1>
            <p className="text-sm text-slate-600">
              {formatDate(c.startsAt, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}
            </p>
          </div>
          <ConsultationStatusBadge consultation={c} />
        </div>
        <p className="mt-2 text-sm text-slate-600">{c.status === 'missed' ? 'You did not join this consultation.' : info.hint}</p>

        {justBooked && hold && c.paymentState === 'pending' && (
          <Alert tone="success" className="mt-3">
            Your slot is held. Add any reports below, then pay to confirm it.
          </Alert>
        )}

        {c.status === 'awaiting_payment' && (
          <div className="mt-4 space-y-2 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
            <p className="text-sm text-amber-900">
              {hold ? (
                <>
                  Pay within <span className="font-mono font-semibold tabular-nums">{hold}</span> to keep this slot.
                </>
              ) : (
                'The time to pay has run out, so this slot is being released. If you have just paid, this page updates by itself in a moment.'
              )}
            </p>
            {hold && (
              <Button
                isLoading={pay.isPending}
                onClick={() => pay.mutate({ purpose: 'appointment', referenceId: c.appointment.id })}
              >
                <CreditCard className="size-4" aria-hidden="true" />
                {c.paymentState === 'failed' ? 'Try again: pay' : 'Pay'} {formatCurrency(c.appointment.fee)} and confirm
              </Button>
            )}
            {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
          </div>
        )}

        {(c.status === 'scheduled' || c.status === 'waiting' || c.status === 'in_progress') && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-brand-50 p-3">
            <Button disabled={!c.canJoin} onClick={() => navigate(`/my-consultations/${c.id}/room`)}>
              <Video className="size-4" aria-hidden="true" />
              {c.status === 'scheduled' ? 'Join video consultation' : 'Rejoin video consultation'}
            </Button>
            <p className="text-sm text-slate-700">
              {c.canJoin ? startsInLabel(c.startsAt, now) : (c.joinBlockedReason ?? startsInLabel(c.startsAt, now))}
            </p>
          </div>
        )}

        {c.status === 'doctor_unavailable' && (
          <Alert tone="error" className="mt-4" title="The doctor could not take this consultation">
            {c.unavailableReason && <p>{c.unavailableReason}</p>}
            <p>Pick a new time at no extra cost, or cancel for a full refund.</p>
          </Alert>
        )}
        {c.status === 'missed' && c.canReschedule && (
          <Alert tone="info" className="mt-4">
            You can pick a new time for this consultation within a week.
          </Alert>
        )}
        {c.status === 'cancelled' && c.cancelReason && (
          <p className="mt-2 text-sm text-slate-600">Reason: {c.cancelReason}</p>
        )}
        {refund && (
          <Alert tone={c.refund?.status === 'processed' ? 'success' : 'info'} className="mt-3">
            {refund}
            {c.refund?.status === 'processed' && ' to your original payment method. It can take 5–7 working days to show.'}
          </Alert>
        )}

        {(c.canReschedule || c.canCancel) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {c.canReschedule && (
              <Button variant="secondary" onClick={() => setModal('reschedule')}>
                <CalendarClock className="size-4" aria-hidden="true" />
                {c.freeReschedule ? 'Pick a new time (free)' : 'Reschedule'}
              </Button>
            )}
            {c.canCancel && (
              <Button variant="ghost" onClick={() => setModal('cancel')}>
                <XCircle className="size-4" aria-hidden="true" />
                Cancel
              </Button>
            )}
          </div>
        )}
      </div>

      {c.hasPrescription && (
        <Panel title="Prescription">
          <div className="py-2">
            <QueryState query={prescription}>{(p) => <PrescriptionView prescription={p} consultationId={c.id} />}</QueryState>
          </div>
        </Panel>
      )}

      <Panel title="Details">
        <dl className="divide-y divide-slate-100">
          {c.appointment.forMember && <Row label="For">{c.appointment.forMember.name}</Row>}
          <Row label="Symptoms">
            <span className="whitespace-pre-line">{c.symptoms}</span>
          </Row>
          {c.concerns && (
            <Row label="Other concerns">
              <span className="whitespace-pre-line">{c.concerns}</span>
            </Row>
          )}
          <Row label="Fee">
            {formatCurrency(c.appointment.fee)}
            {c.appointment.paymentStatus === 'paid' && <span className="ml-1 text-xs text-emerald-700">· paid</span>}
          </Row>
          {c.completedAt && (
            <Row label="Completed">{formatDate(c.completedAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Row>
          )}
        </dl>
      </Panel>

      <Panel title="Previous prescriptions & reports">
        <div className="py-2">
          <AttachmentsPanel consultation={c} editable={EDITABLE_FILES.has(c.status)} />
        </div>
      </Panel>

      <ActivityPanel consultation={c} />

      <CancelConsultModal consultation={c} as="patient" open={modal === 'cancel'} onClose={() => setModal(null)} />
      <RescheduleConsultModal
        consultation={c}
        as="patient"
        open={modal === 'reschedule'}
        onClose={() => setModal(null)}
        maxReschedules={settings.data?.maxPatientReschedules}
      />
    </>
  );
}
