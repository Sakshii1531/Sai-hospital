import { ClipboardList, FlaskConical, KeyRound, MapPin, Phone, Receipt, Stethoscope } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader } from '@/components/ui';
import { AwaitingPayment, ItemInvoiceButton } from '@/features/payments';
import { http } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/api-error';
import type { Schemas } from '@/types/api';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import { useHomeVisit, useLinkCollection, useUnlinkCollection, type HomeVisit } from '../api';
import { CancelDialog, RescheduleDialog } from '../components/PatientDialogs';
import { FEE_REASON_LABEL } from '../labels';
import { DispatchSteps, HomeVisitStatusBadge, PriceLines } from '../status';

const day = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** A patient's home visit: the code for the door, where the doctor is, what to do if it's missed, the bill. */
export function HomeVisitDetailPage() {
  const { id = '' } = useParams();
  const query = useHomeVisit(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Home visit" description="The doctor's visit to your home." />
      <QueryState query={query}>{(v) => <Details visit={v} />}</QueryState>
    </div>
  );
}

function Details({ visit: v }: { visit: HomeVisit }) {
  const [dialog, setDialog] = useState<'cancel' | 'reschedule'>();
  const unlink = useUnlinkCollection();
  const terms = v.terms;
  const open = !['cancelled', 'expired', 'completed'].includes(v.status);
  return (
    <>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold text-slate-900">{v.doctor.name}</p>
            <p className="text-sm text-slate-600">
              {v.department.name} · {v.branch.name}
            </p>
            <p className="mt-1 text-sm font-medium text-slate-800">
              {day(v.date)} · {formatTimeOfDay(v.time)}
              {v.forMember && <span className="font-normal text-slate-500"> · for {v.forMember.name}</span>}
            </p>
          </div>
          <div className="text-right">
            <HomeVisitStatusBadge visit={v} />
            <p className="mt-1 font-mono text-xs text-slate-500">{v.visitNo}</p>
          </div>
        </div>
        <DispatchSteps status={v.status} />
        {v.routeNote && v.status !== 'completed' && (
          <p className="text-xs text-slate-500">Route: {v.routeNote}</p>
        )}
      </section>

      {v.verificationCode && (
        <section className="flex items-center gap-4 rounded-xl border border-brand-200 bg-brand-50 p-4">
          <KeyRound className="size-6 shrink-0 text-brand-700" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-sm text-brand-900">
              Your visit code. Tell it to the doctor at the door; never share it earlier.
            </p>
          </div>
          <p
            className="font-mono text-3xl font-bold tracking-[0.3em] text-brand-800"
            aria-label={`Code ${v.verificationCode.split('').join(' ')}`}
          >
            {v.verificationCode}
          </p>
        </section>
      )}

      {v.status === 'pending_payment' && (
        <Alert tone="info" title="Pay to confirm">
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <p>The time is held for you while you pay {formatCurrency(v.pricing.total)} online.</p>
            <AwaitingPayment
              purpose="home_visit"
              referenceId={v.id}
              amount={v.pricing.total}
              holdUntil={v.holdExpiresAt}
            />
          </div>
        </Alert>
      )}

      {v.status === 'missed' && v.miss && (
        <Alert
          tone="info"
          title={v.miss.by === 'hospital' ? 'We have to move your visit' : 'We missed you at home'}
        >
          <p>
            {v.miss.reason}.{' '}
            {v.miss.by === 'hospital'
              ? `Pick a new time free of charge, or cancel for a full refund of ${formatCurrency(terms?.cancelRefund ?? 0)}, the home-visit fee included.`
              : `What you paid stays as credit: pick a new time until ${day(v.miss.validUntil)} at no extra charge. If you cancel, or don't by then, ${formatCurrency(terms?.cancelRefund ?? 0)} comes back to you and the missed-visit fee of ${formatCurrency(terms?.cancelFee ?? 0)} is kept.`}
          </p>
          <p className="mt-1 text-xs">Valid until {day(v.miss.validUntil)}.</p>
        </Alert>
      )}

      {open && terms && (terms.canReschedule || terms.canCancel) && (
        <div className="flex flex-wrap gap-2">
          {terms.canReschedule && <Button onClick={() => setDialog('reschedule')}>Pick a new time</Button>}
          {terms.canCancel && (
            <Button variant="secondary" onClick={() => setDialog('cancel')}>
              Cancel{terms.cancelFee > 0 ? '' : ' (full refund)'}
            </Button>
          )}
        </div>
      )}

      {v.cancellation && (
        <Alert tone="info" title={v.status === 'expired' ? 'Closed' : 'Cancelled'}>
          {v.cancellation.reason}.{' '}
          {v.cancellation.refund > 0 && `${formatCurrency(v.cancellation.refund)} back to you`}
          {v.cancellation.fee > 0 &&
            v.cancellation.feeReason &&
            `; ${FEE_REASON_LABEL[v.cancellation.feeReason].toLowerCase()} of ${formatCurrency(v.cancellation.fee)} kept`}
          .
        </Alert>
      )}

      {v.status === 'completed' && (
        <Card icon={ClipboardList} title="Prescription and follow-up">
          <p className="mb-3 text-sm text-slate-600">
            {v.hasPrescription
              ? 'The prescription is ready, with any tests the doctor advised (book them in one tap).'
              : 'If the doctor adds a prescription, we will tell you.'}
            {v.followUpDate && ` A follow-up is advised on ${day(v.followUpDate)}.`}
          </p>
          <Link
            to={`/my-appointments/${v.appointmentId}`}
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            View prescription, tests and follow-up
          </Link>
        </Card>
      )}

      <Card icon={MapPin} title="Visit details">
        <dl className="space-y-2 text-sm">
          <Row label="Address">{v.fullAddress}</Row>
          <Row label="Phone">
            <span className="inline-flex items-center gap-1">
              <Phone className="size-3.5" aria-hidden="true" />
              {v.contactPhone}
            </span>
          </Row>
          <Row label="Symptoms">{v.symptoms}</Row>
          {v.notes && <Row label="Notes">{v.notes}</Row>}
        </dl>
      </Card>

      <Card icon={Receipt} title="Payment">
        <PriceLines pricing={v.pricing} />
        {(v.paid > 0 || v.refunded > 0) && (
          <p className="mt-2 text-sm text-slate-700">
            Paid {formatCurrency(v.paid)}
            {v.refunded > 0 && ` · refunded ${formatCurrency(v.refunded)}`}
          </p>
        )}
        {v.invoices.length > 0 && (
          <div className="mt-3">
            <ItemInvoiceButton purpose="home_visit" referenceId={v.id} />
          </div>
        )}
      </Card>

      <Card icon={FlaskConical} title="Home sample collection">
        {v.homeCollection ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              <Link
                to={`/my-home-collections/${v.homeCollection.id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                {v.homeCollection.bookingNo}
              </Link>{' '}
              · {day(v.homeCollection.date)}, {formatTimeOfDay(v.homeCollection.slotStart)} · goes its own
              way: a delay or cancellation of one never holds up the other.
            </p>
            {open && (
              <Button
                variant="ghost"
                size="sm"
                isLoading={unlink.isPending}
                onClick={() => unlink.mutate({ id: v.id })}
              >
                Unlink
              </Button>
            )}
          </div>
        ) : (
          <>
            {open && <LinkCollection visit={v} />}
            <p className="text-sm text-slate-600">
              Need tests too?{' '}
              <Link to="/home-collection/book" className="font-medium text-brand-700 hover:underline">
                Book a home sample collection
              </Link>{' '}
              at the same address. It is a separate booking, so each keeps its own time and status.
            </p>
          </>
        )}
        {unlink.isError && <p className="mt-2 text-sm text-red-700">{getErrorMessage(unlink.error)}</p>}
      </Card>

      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Stethoscope className="size-3.5" aria-hidden="true" />
        Hospital visits and video consultations are booked from Book appointment.
      </p>

      {dialog === 'cancel' && <CancelDialog visit={v} open onClose={() => setDialog(undefined)} />}
      {dialog === 'reschedule' && <RescheduleDialog visit={v} open onClose={() => setDialog(undefined)} />}
    </>
  );
}

/** The person's open home sample collections, to keep alongside this visit. */
function LinkCollection({ visit: v }: { visit: HomeVisit }) {
  const link = useLinkCollection();
  const mine = useQuery({
    queryKey: ['home-collection', 'mine', { page: 1, limit: 20, view: 'active' }],
    queryFn: () =>
      http.getPage<Schemas['HomeCollectionBooking']>('/home-collection/bookings/mine', {
        params: { page: 1, limit: 20, view: 'active' },
      }),
  });
  const same = (mine.data?.items ?? []).filter((b) => (b.forMember?.id ?? '') === (v.forMember?.id ?? ''));
  if (!same.length) return null;
  return (
    <ul className="mb-3 space-y-2">
      {same.map((b) => (
        <li
          key={b.id}
          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
        >
          <span>
            {b.bookingNo} · {day(b.date)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            isLoading={link.isPending}
            onClick={() => link.mutate({ id: v.id, bookingId: b.id })}
          >
            Keep with this visit
          </Button>
        </li>
      ))}
      {link.isError && <li className="text-sm text-red-700">{getErrorMessage(link.error)}</li>}
    </ul>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-2">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-words text-slate-800">{children}</dd>
    </div>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Receipt; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
        <Icon className="size-4 text-brand-600" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}
