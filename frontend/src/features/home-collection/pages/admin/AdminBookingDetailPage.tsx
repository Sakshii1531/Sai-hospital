import { CalendarClock, Check, MapPin, Phone, Undo2, UserPlus, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { Link, useParams, useSearchParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader, Panel, Spinner, TextAreaField, TextField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { IntakeFacts } from '@/features/family';
import { getErrorMessage } from '@/lib/api-error';
import { requiredReason, rupeesUpTo } from '@/lib/schemas';
import { cn } from '@/lib/cn';
import { contactLine, formatCurrency, formatDate } from '@/lib/format';

import {
  useApproveBooking,
  useAssignTechnician,
  useBookingActivity,
  useHomeCollection,
  useHomeCollectionSettings,
  useManualRefund,
  useRejectBooking,
  useTechnicianOptions,
  type HomeCollection,
} from '../../api';
import { CancelDialog, RescheduleDialog } from '../../components/BookingDialogs';
import { ReportReleaseButtons, UploadReport } from '../../components/ReportAdmin';
import { SampleActions } from '../../components/SampleActions';
import { VisitPanel } from '../../components/VisitPanel';
import {
  BookingStatusBadge,
  HcPaymentBadge,
  PriceBreakdown,
  ReportFiles,
  SampleList,
  Timeline,
} from '../../components/parts';
import { nextStep } from '../../next-step';
import { addressText, FAILURE_REASON, formatSlot, ID_PROOF, mapsLink } from '../../status';

// Mirrors the API's rules (booking.service.ts), so only possible actions are offered.
const APPROVABLE: HomeCollection['status'][] = ['confirmed'];
/** A technician is assigned only after the booking is approved. */
const ASSIGNABLE: HomeCollection['status'][] = ['approved', 'assigned', 'on_the_way'];
const REJECTABLE: HomeCollection['status'][] = [
  'pending_payment',
  'confirmed',
  'approved',
  'reschedule_required',
];
const RESCHEDULABLE: HomeCollection['status'][] = [
  'confirmed',
  'approved',
  'assigned',
  'on_the_way',
  'reschedule_required',
  'collection_failed',
  'partially_collected',
  'recollection_required',
];
const CANCELLABLE: HomeCollection['status'][] = [
  'pending_payment',
  'confirmed',
  'approved',
  'assigned',
  'on_the_way',
  'reached',
  'reschedule_required',
  'collection_failed',
];

function AssignDialog({ booking: b, onClose }: { booking: HomeCollection; onClose: () => void }) {
  const options = useTechnicianOptions(b.id, true);
  const assign = useAssignTechnician();
  return (
    <Modal open onClose={onClose} title={b.technician ? 'Reassign technician' : 'Assign technician'}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {formatDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })}, {formatSlot(b.slot)} ·{' '}
          {b.area} · {b.branch.name}
        </p>
        {assign.isError && <Alert tone="error">{getErrorMessage(assign.error)}</Alert>}
        {options.isPending ? (
          <Spinner className="size-5 text-brand-600" />
        ) : options.data?.length === 0 ? (
          <Alert tone="info">No technicians at this branch. Add one under Technicians.</Alert>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {options.data?.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                <div>
                  <p className={cn('font-medium', t.available ? 'text-slate-900' : 'text-slate-400')}>
                    {t.name} <span className="text-xs font-normal text-slate-500">{t.employeeCode}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {t.available
                      ? `${t.bookingsThatDay} visit${t.bookingsThatDay === 1 ? '' : 's'} that day`
                      : t.reason}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={b.technician?.id === t.id ? 'secondary' : 'primary'}
                  disabled={!t.available || b.technician?.id === t.id}
                  isLoading={assign.isPending && assign.variables.technicianId === t.id}
                  onClick={() => assign.mutate({ id: b.id, technicianId: t.id }, { onSuccess: onClose })}
                >
                  {b.technician?.id === t.id ? 'Assigned' : 'Assign'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

const reasonSchema = z.object({ reason: requiredReason });

function RejectDialog({ booking: b, onClose }: { booking: HomeCollection; onClose: () => void }) {
  const reject = useRejectBooking();
  const [reason, setReason] = useState('');
  const { errors, validate } = useFieldErrors(reasonSchema, { reason });
  return (
    <Modal open onClose={onClose} title={`Reject ${b.bookingNo}?`}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const data = validate();
          if (!data) return;
          reject.mutate({ id: b.id, ...data }, { onSuccess: onClose });
        }}
      >
        {reject.isError && <Alert tone="error">{getErrorMessage(reject.error)}</Alert>}
        <TextAreaField
          label="Reason (shown to the patient)"
          rows={3}
          maxLength={300}
          error={errors.reason}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        {b.paidAmount > 0 && (
          <p className="text-sm text-slate-600">
            {formatCurrency(b.paidAmount)} paid will be refunded in full.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" variant="danger" isLoading={reject.isPending}>
            Reject booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RefundDialog({ booking: b, onClose }: { booking: HomeCollection; onClose: () => void }) {
  const refund = useManualRefund();
  const max = b.paidAmount - b.refundedAmount;
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const { errors, validate } = useFieldErrors(reasonSchema.extend({ amount: rupeesUpTo(max) }), {
    amount,
    reason,
  });
  return (
    <Modal open onClose={onClose} title="Refund part of the payment">
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const data = validate();
          if (!data) return;
          refund.mutate({ id: b.id, ...data }, { onSuccess: onClose });
        }}
      >
        {refund.isError && <Alert tone="error">{getErrorMessage(refund.error)}</Alert>}
        <TextField
          label="Amount (₹)"
          type="number"
          min={1}
          max={max}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amount}
          hint={`Up to ${formatCurrency(max)} can still be refunded.`}
        />
        <TextField
          label="Reason"
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          hint="e.g. a test that could not be done"
          error={errors.reason}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" isLoading={refund.isPending}>
            Refund
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** "Step 1 of 4 · Approve": what to do with this booking now, in one line. */
function NextStepBanner({ booking }: { booking: HomeCollection }) {
  const next = nextStep(booking);
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        next.action
          ? 'border-brand-200 bg-brand-50 text-brand-900'
          : 'border-slate-200 bg-slate-50 text-slate-700',
      )}
    >
      {next.step && (
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
          {next.step}
        </span>
      )}
      <div>
        <p className="font-medium">
          {next.action
            ? `Next step${next.step ? ` (${next.step} of 4)` : ''}: ${next.label}`
            : 'Nothing to do'}
        </p>
        <p className="text-[13px] opacity-80">{next.hint}</p>
      </div>
    </div>
  );
}

/** Admin: one booking with everything about it, and every action on it. */
export function AdminBookingDetailPage() {
  const { id = '' } = useParams();
  const query = useHomeCollection(id, { refetchInterval: 30_000 });
  const activity = useBookingActivity(id);
  const settings = useHomeCollectionSettings();
  const approve = useApproveBooking();
  // "Assign technician" on the list opens the dialog straight away.
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<'assign' | 'reject' | 'cancel' | 'reschedule' | 'refund' | null>(
    params.get('do') === 'assign' ? 'assign' : null,
  );
  const close = () => {
    setDialog(null);
    if (params.has('do')) setParams({}, { replace: true });
  };

  return (
    <QueryState query={query}>
      {(b) => (
        <div className="space-y-4">
          <PageHeader
            title={`Booking ${b.bookingNo}`}
            description={`${b.patient.name} (${contactLine(b.patient)}) · booked ${formatDate(b.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}
            actions={
              <Link to="/admin/home-collections" className="text-sm font-medium text-brand-700">
                All bookings
              </Link>
            }
          />

          <div className="flex flex-wrap items-center gap-2">
            <BookingStatusBadge status={b.status} />
            <HcPaymentBadge booking={b} />
            {b.isLate && <span className="text-sm font-medium text-red-700">Technician late</span>}
            {b.reportDelayed && <span className="text-sm font-medium text-amber-700">Reports overdue</span>}
            <span className="flex-1" />
            {APPROVABLE.includes(b.status) && (
              <Button size="sm" isLoading={approve.isPending} onClick={() => approve.mutate(b.id)}>
                <Check className="size-4" aria-hidden="true" />
                Approve
              </Button>
            )}
            {ASSIGNABLE.includes(b.status) && (
              <Button
                size="sm"
                variant={b.technician ? 'secondary' : 'primary'}
                onClick={() => setDialog('assign')}
              >
                <UserPlus className="size-4" aria-hidden="true" />
                {b.technician ? 'Reassign' : 'Assign technician'}
              </Button>
            )}
            {RESCHEDULABLE.includes(b.status) && (
              <Button size="sm" variant="secondary" onClick={() => setDialog('reschedule')}>
                <CalendarClock className="size-4" aria-hidden="true" />
                Reschedule
              </Button>
            )}
            {b.paidAmount > b.refundedAmount && !CANCELLABLE.includes(b.status) && (
              <Button size="sm" variant="secondary" onClick={() => setDialog('refund')}>
                <Undo2 className="size-4" aria-hidden="true" />
                Refund
              </Button>
            )}
            {REJECTABLE.includes(b.status) && (
              <Button
                size="sm"
                variant="ghost"
                className="text-red-700 hover:bg-red-50"
                onClick={() => setDialog('reject')}
              >
                <X className="size-4" aria-hidden="true" />
                Reject
              </Button>
            )}
            {CANCELLABLE.includes(b.status) && (
              <Button
                size="sm"
                variant="ghost"
                className="text-red-700 hover:bg-red-50"
                onClick={() => setDialog('cancel')}
              >
                <XCircle className="size-4" aria-hidden="true" />
                Cancel
              </Button>
            )}
          </div>
          {approve.isError && <Alert tone="error">{getErrorMessage(approve.error)}</Alert>}
          <NextStepBanner booking={b} />
          {b.failure && (
            <Alert tone="error" title="Visit unsuccessful">
              {FAILURE_REASON[b.failure.reason]}
              {b.failure.note && ` — ${b.failure.note}`} (
              {formatDate(b.failure.at, {
                hour: 'numeric',
                minute: '2-digit',
                day: 'numeric',
                month: 'short',
              })}
              )
            </Alert>
          )}
          {b.cancellation && (
            <Alert tone="info">
              {b.status === 'rejected' ? 'Rejected' : 'Cancelled'} by {b.cancellation.by}:{' '}
              {b.cancellation.reason}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Panel title="Visit">
                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Patient</dt>
                    <dd className="font-medium text-slate-900">
                      {b.patientDetails.name}, {b.patientDetails.age} y, {b.patientDetails.gender}
                      {b.forMember && (
                        <span className="font-normal text-slate-500"> · family ({b.forMember.relation})</span>
                      )}
                    </dd>
                    {b.patientDetails.phone && (
                      <a
                        href={`tel:${b.patientDetails.phone}`}
                        className="inline-flex items-center gap-1 text-brand-700"
                      >
                        <Phone className="size-3.5" aria-hidden="true" />
                        {b.patientDetails.phone}
                      </a>
                    )}
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">When</dt>
                    <dd className="font-medium text-slate-900">
                      {formatDate(b.date, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      , {formatSlot(b.slot)}
                    </dd>
                    <dd className="text-xs text-slate-500">
                      Visit {b.visit} · rescheduled {b.rescheduleCount}×
                    </dd>
                  </div>
                  {b.address && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">
                        Address · {b.area} · {b.branch.name}
                      </dt>
                      <dd>
                        <a
                          href={mapsLink(b.address)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex gap-1 text-slate-800 hover:text-brand-700"
                        >
                          <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                          {addressText(b.address)}
                        </a>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-slate-500">Technician</dt>
                    <dd className="text-slate-800">
                      {b.technician
                        ? `${b.technician.name} (${b.technician.employeeCode}) · ${b.technician.phone}`
                        : 'Not assigned'}
                    </dd>
                    {b.delay && (
                      <dd className="text-xs text-amber-800">
                        Running {b.delay.etaMinutes} min late{b.delay.note ? ` — ${b.delay.note}` : ''}
                      </dd>
                    )}
                  </div>
                  {b.collection && (
                    <div>
                      <dt className="text-xs text-slate-500">Collection checks</dt>
                      <dd className="text-slate-800">
                        ID verified
                        {b.collection.idProofType
                          ? ` (${ID_PROOF[b.collection.idProofType as keyof typeof ID_PROOF] ?? b.collection.idProofType})`
                          : ''}{' '}
                        · preparation {b.collection.preparationFollowed ? 'followed' : 'not followed'}
                      </dd>
                    </div>
                  )}
                  {b.notes && b.notes !== b.intake?.illness && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">Patient notes</dt>
                      <dd className="text-slate-800">{b.notes}</dd>
                    </div>
                  )}
                </dl>
              </Panel>
              {b.intake && (
                <Panel title="From the booking form">
                  <IntakeFacts intake={b.intake} />
                </Panel>
              )}
              <VisitPanel booking={b} />
              <Panel title="Samples">
                <SampleList samples={b.samples} showReplaced actions={(s) => <SampleActions sample={s} />} />
              </Panel>
              <Panel title="Reports">
                <div className="space-y-3">
                  <ReportFiles booking={b} staff />
                  {b.reports
                    .filter((r) => r.status === 'uploaded')
                    .map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm"
                      >
                        <span>
                          Not yet released: {r.fileName} ({r.tests.join(', ')})
                        </span>
                        <ReportReleaseButtons report={r} />
                      </div>
                    ))}
                  <UploadReport booking={b} />
                </div>
              </Panel>
              <Panel title="Charges & payment">
                <PriceBreakdown
                  items={b.items}
                  pricing={b.pricing}
                  paid={b.paidAmount}
                  refunded={b.refundedAmount}
                />
                <p className="mt-2 text-xs text-slate-500">
                  {b.paymentMode === 'online' ? 'Paying online' : 'Paying on collection'}
                </p>
              </Panel>
            </div>
            <Panel title="Activity">
              {activity.isPending ? (
                <Spinner className="size-5 text-brand-600" />
              ) : (
                <Timeline
                  entries={(activity.data ?? []).map((a) => ({
                    key: a.id,
                    action: a.action,
                    at: a.occurredAt,
                    note: a.note,
                    actor: a.actor,
                  }))}
                />
              )}
            </Panel>
          </div>

          {dialog === 'assign' && <AssignDialog booking={b} onClose={close} />}
          {dialog === 'reject' && <RejectDialog booking={b} onClose={close} />}
          {dialog === 'refund' && <RefundDialog booking={b} onClose={close} />}
          <CancelDialog booking={b} admin open={dialog === 'cancel'} onClose={close} />
          {dialog === 'reschedule' && (
            <RescheduleDialog
              booking={b}
              admin
              maxDaysAhead={settings.data?.maxDaysAhead ?? 14}
              open
              onClose={close}
            />
          )}
        </div>
      )}
    </QueryState>
  );
}
