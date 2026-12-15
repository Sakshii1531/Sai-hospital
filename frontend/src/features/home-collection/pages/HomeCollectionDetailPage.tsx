import { CalendarClock, CircleAlert, FlaskConical, KeyRound, MapPin, Phone, UserRound, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader, Panel } from '@/components/ui';
import { PayOnlineButton } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';

import { useHomeCollection, useHomeCollectionConfig, usePayOnCollection, type HomeCollection } from '../api';
import { CancelDialog, RescheduleDialog, VisitLabDialog } from '../components/BookingDialogs';
import {
  BookingStatusBadge,
  BookingTracker,
  HcPaymentBadge,
  PriceBreakdown,
  ReportFiles,
  Timeline,
} from '../components/parts';
import { bookingTimeline } from '../timeline';
import { addressText, CLOSED, FAILURE_REASON, formatSlot } from '../status';

/** Failures on the hospital's side: the patient is never charged for the visit. */
const HOSPITAL_SIDE: string[] = ['collection_unsuccessful', 'other'];

/** A missed collection can move to the hospital lab until its last valid day. */
const canVisitLab = (b: HomeCollection) =>
  b.status === 'collection_failed' &&
  !!b.labVisitUntil &&
  b.labVisitUntil >= hospitalToday() &&
  (b.paymentStatus === 'paid' || b.paymentStatus === 'unpaid');

/** The code the patient reads out to the technician when the sample is taken. */
function CollectionCode({ code }: { code: string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 p-3">
      <span className="flex size-10 items-center justify-center rounded-full bg-white text-brand-700">
        <KeyRound className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-600">Collection code: tell it to the technician only when they take your sample</p>
        <p className="font-mono text-2xl font-semibold tracking-[0.4em] text-brand-800" aria-label={`Code ${code.split('').join(' ')}`}>
          {code}
        </p>
      </div>
    </div>
  );
}

/** Status-specific guidance at the top of the page. */
function Notice({ b, onChoose }: { b: HomeCollection; onChoose: (next: 'reschedule' | 'lab') => void }) {
  switch (b.status) {
    case 'pending_payment':
      return (
        <Alert tone="info" title="Complete your payment">
          Your time is held
          {b.holdExpiresAt &&
            ` until ${formatDate(b.holdExpiresAt, { hour: 'numeric', minute: '2-digit' })}`}
          . If payment fails you can try again or switch to paying on collection.
        </Alert>
      );
    case 'expired':
      return (
        <Alert tone="info">
          This booking was released because payment wasn't completed in time. If money left your account it is
          refunded automatically, or your booking is confirmed when it arrives.
        </Alert>
      );
    case 'reschedule_required':
      return (
        <Alert tone="info" title="Please pick a new time">
          We can't make the original time (for example a holiday or technician availability). Choose a new slot below,
          or cancel for a full refund.
        </Alert>
      );
    case 'collection_failed':
      return (
        <Alert tone="error" title="The sample couldn't be collected">
          {b.failure ? FAILURE_REASON[b.failure.reason] : 'The visit was unsuccessful'}
          {b.failure?.note && ` — ${b.failure.note}`}.{' '}
          {canVisitLab(b)
            ? `Book another home visit, or give the sample at the hospital lab by ${formatDate(b.labVisitUntil!, { day: 'numeric', month: 'short' })} at no extra test charge.`
            : 'Pick a new time for another visit.'}
          {b.failure && HOSPITAL_SIDE.includes(b.failure.reason) && (
            <span className="mt-1 block">
              This was on our side, so another home visit is free
              {b.labVisitRefund
                ? `, and if you visit the lab instead we refund the ${formatCurrency(b.labVisitRefund)} home-visit fee`
                : ''}
              .
            </span>
          )}
          {(b.canReschedule || canVisitLab(b)) && (
            <span className="mt-3 flex flex-wrap gap-2">
              {b.canReschedule && (
                <Button size="sm" variant="secondary" onClick={() => onChoose('reschedule')}>
                  <CalendarClock className="size-4" aria-hidden="true" />
                  Pick a new time
                </Button>
              )}
              {canVisitLab(b) && (
                <Button size="sm" variant="secondary" onClick={() => onChoose('lab')}>
                  <FlaskConical className="size-4" aria-hidden="true" />
                  Visit the hospital lab instead
                </Button>
              )}
            </span>
          )}
        </Alert>
      );
    case 'moved_to_lab':
      return (
        <Alert tone="info" title="You're visiting the hospital lab instead">
          This home visit is closed and your tests moved to a hospital lab booking
          {b.labOrder && ` (${b.labOrder.orderNo})`}. Show it at reception on your visit day.
          {b.labOrder && (
            <span className="mt-2 block">
              <Link to={`/my-reports?order=${b.labOrder.id}`} className="font-medium text-brand-700 underline">
                Open the lab booking
              </Link>
            </span>
          )}
        </Alert>
      );
    case 'recollection_required':
      return (
        <Alert tone="info" title="A new sample is needed">
          One of your samples could not be tested. A new visit is free of charge: choose a time below or wait for our
          team to call you.
        </Alert>
      );
    case 'rejected':
      return <Alert tone="error">{b.cancellation?.reason ?? 'This booking could not be accepted.'}</Alert>;
    case 'cancelled':
      return (
        <Alert tone="info">
          Cancelled{b.cancellation?.reason ? `: ${b.cancellation.reason}` : ''}.
          {b.paymentStatus === 'refund_pending' && ' Your refund is being processed.'}
          {b.paymentStatus === 'refunded' && ` ${formatCurrency(b.refundedAmount)} refunded.`}
        </Alert>
      );
    default:
      return null;
  }
}

/** Patient: one home collection — progress, technician, samples, payment, reports and history. */
export function HomeCollectionDetailPage() {
  const { id } = useParams();
  // Live while a technician is out: refresh every 30 s.
  const query = useHomeCollection(id, { refetchInterval: 30_000 });
  const config = useHomeCollectionConfig();
  const payLater = usePayOnCollection();
  const justBooked = (useLocation().state as { booked?: boolean } | null)?.booked;
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<'cancel' | 'reschedule' | 'lab' | null>(null);

  return (
    <QueryState query={query}>
      {(b) => (
        <div className="space-y-4 lg:space-y-5">
          <PageHeader
            title={`Home collection ${b.bookingNo}`}
            description={`${formatDate(b.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${formatSlot(b.slot)}`}
            actions={
              <Link to="/my-home-collections" className="text-sm font-medium text-brand-700">
                All bookings
              </Link>
            }
          />
          {justBooked && (
            <Alert tone="success" title="Booking confirmed">
              Booking ID {b.bookingNo}. We'll let you know when a technician is assigned.
            </Alert>
          )}
          <Notice b={b} onChoose={setDialog} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Panel title="Progress" action={<BookingStatusBadge status={b.status} patient />}>
                <BookingTracker status={b.status} />
                {b.collectionOtp && <CollectionCode code={b.collectionOtp} />}
                {b.technician && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3">
                    <div className="flex items-center gap-3">
                      <span className="flex size-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                        <UserRound className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="font-medium text-slate-900">{b.technician.name}</p>
                        <p className="text-xs text-slate-500">Your technician · ID {b.technician.employeeCode}</p>
                      </div>
                    </div>
                    <a
                      href={`tel:${b.technician.phone.replace(/\s/g, '')}`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      {b.technician.phone}
                    </a>
                    {b.delay && (
                      <p className="flex w-full items-center gap-1.5 text-sm text-amber-800">
                        <CalendarClock className="size-4" aria-hidden="true" />
                        Running about {b.delay.etaMinutes} minutes late{b.delay.note ? ` — ${b.delay.note}` : ''}
                      </p>
                    )}
                  </div>
                )}
              </Panel>

              <Panel title="Reports">
                <ReportFiles booking={b} />
              </Panel>

              <Panel title="Tests & payment" action={<HcPaymentBadge booking={b} />}>
                <PriceBreakdown items={b.items} pricing={b.pricing} paid={b.paidAmount} refunded={b.refundedAmount} />
                {b.paymentStatus === 'unpaid' && !CLOSED.includes(b.status) && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <PayOnlineButton
                      purpose="home_collection"
                      referenceId={b.id}
                      amount={b.pricing.total}
                      offlineHint="Pay the technician by cash, UPI or card at collection."
                    />
                    {b.status === 'pending_payment' && config.data?.allowCashOnCollection && (
                      <Button variant="secondary" isLoading={payLater.isPending} onClick={() => payLater.mutate(b.id)}>
                        Pay on collection instead
                      </Button>
                    )}
                  </div>
                )}
                {payLater.isError && <Alert tone="error">{getErrorMessage(payLater.error)}</Alert>}
              </Panel>
            </div>

            <div className="space-y-4">
              <Panel title="Visit">
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Patient</dt>
                    <dd className="font-medium text-slate-900">
                      {b.patientDetails.name} · {b.patientDetails.age} y
                    </dd>
                  </div>
                  {b.address && (
                    <div>
                      <dt className="text-xs text-slate-500">Address</dt>
                      <dd className="flex gap-1.5 text-slate-800">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                        {addressText(b.address)}
                      </dd>
                    </div>
                  )}
                  {b.visit > 1 && (
                    <div>
                      <dt className="text-xs text-slate-500">Visit</dt>
                      <dd className="text-slate-800">Visit {b.visit}</dd>
                    </div>
                  )}
                </dl>
                {(b.canReschedule || b.canCancel) && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {b.canReschedule && (
                      <Button size="sm" variant="secondary" onClick={() => setDialog('reschedule')}>
                        <CalendarClock className="size-4" aria-hidden="true" />
                        Reschedule
                      </Button>
                    )}
                    {b.canCancel && (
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
                )}
                {!b.canCancel && ['on_the_way', 'reached'].includes(b.status) && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                    <CircleAlert className="size-3.5" aria-hidden="true" />
                    The technician is on the way. Call them or the hospital to change anything.
                  </p>
                )}
              </Panel>
              <Panel title="History">
                <Timeline entries={bookingTimeline(b)} />
              </Panel>
            </div>
          </div>

          {dialog === 'lab' && (
            <VisitLabDialog
              booking={b}
              open
              onClose={() => setDialog(null)}
              onDone={(moved) => moved.labOrder && navigate(`/my-reports?order=${moved.labOrder.id}`)}
            />
          )}
          <CancelDialog booking={b} open={dialog === 'cancel'} onClose={() => setDialog(null)} />
          {dialog === 'reschedule' && (
            <RescheduleDialog
              booking={b}
              maxDaysAhead={config.data?.maxDaysAhead ?? 14}
              open
              onClose={() => setDialog(null)}
            />
          )}
        </div>
      )}
    </QueryState>
  );
}
