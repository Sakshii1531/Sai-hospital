import { ExternalLink, History, MapPin, Phone, Receipt, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { PageHeader } from '@/components/ui';
import { Stars } from '@/features/appointments';
import { ItemInvoiceButton } from '@/features/payments';
import { formatCurrency, formatDate, formatMoment, formatTimeOfDay, telLink } from '@/lib/format';

import { useHomeVisit, type HomeVisit } from '../../api';
import { StaffActions } from '../../components/StaffActions';
import { FEE_REASON_LABEL } from '../../labels';
import { DispatchSteps, HomeVisitStatusBadge, PriceLines } from '../../status';

const EVENT_LABEL: Record<string, string> = {
  requested: 'Booked, awaiting payment',
  paid: 'Paid online',
  confirmed: 'Confirmed by the hospital',
  on_the_way: 'Doctor left',
  reached: 'Doctor reached; code checked',
  completed: 'Marked done',
  reopened: 'Reopened',
  rescheduled: 'Moved',
  missed_by_patient: 'Missed: patient not at home',
  missed_by_hospital: "Missed: the hospital's side",
  cancelled: 'Cancelled',
  expired: 'Closed: not used in time',
  collection_linked: 'Home collection linked',
};

/** One home visit for staff and its doctor: who, where, what for, the money, and every step so far. */
export function AdminHomeVisitPage() {
  const { id = '' } = useParams();
  const query = useHomeVisit(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Home visit" description="Patient, address and progress of the visit." />
      <QueryState query={query}>{(v) => <HomeVisitDetails visit={v} />}</QueryState>
    </div>
  );
}

export function HomeVisitDetails({ visit: v }: { visit: HomeVisit }) {
  const who = [v.patient.age !== undefined && `${v.patient.age} years`, v.patient.gender]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold text-slate-900">{v.patient.name}</p>
            {who && <p className="text-sm text-slate-600">{who}</p>}
            <p className="mt-1 text-sm font-medium text-slate-800">
              {formatDate(v.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
              {formatTimeOfDay(v.time)} · {v.doctor.name}
            </p>
          </div>
          <div className="text-right">
            <HomeVisitStatusBadge visit={v} />
            <p className="mt-1 font-mono text-xs text-slate-500">{v.visitNo}</p>
          </div>
        </div>
        <DispatchSteps status={v.status} />
        <StaffActions visit={v} />
      </section>

      <Card icon={MapPin} title="Where and why">
        <dl className="space-y-2 text-sm">
          <Row label="Address">
            {v.fullAddress}{' '}
            <a
              href={v.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
            >
              Google Maps <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </Row>
          <Row label="Phone">
            <a
              href={telLink(v.contactPhone)}
              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
            >
              <Phone className="size-3.5" aria-hidden="true" />
              {v.contactPhone}
            </a>
          </Row>
          <Row label="Symptoms">{v.symptoms}</Row>
          {v.notes && <Row label="Notes">{v.notes}</Row>}
          {v.routeNote && <Row label="Route">{v.routeNote}</Row>}
          {v.miss && (
            <Row label="Missed">
              {v.miss.by === 'hospital' ? 'Our side' : 'Patient not at home'}: {v.miss.reason}. Valid until{' '}
              {formatDate(v.miss.validUntil, { day: 'numeric', month: 'short' })}.
            </Row>
          )}
          {v.homeCollection && (
            <Row label="Lab tests">
              Home collection {v.homeCollection.bookingNo} on{' '}
              {formatDate(v.homeCollection.date, { day: 'numeric', month: 'short' })} (its own booking and
              status)
            </Row>
          )}
        </dl>
      </Card>

      <Card icon={Receipt} title="Payment">
        <PriceLines pricing={v.pricing} />
        <p className="mt-2 text-sm text-slate-700">
          Paid {formatCurrency(v.paid)}
          {v.refunded > 0 && ` · refunded ${formatCurrency(v.refunded)}`}
        </p>
        {v.cancellation && (
          <p className="mt-1 text-sm text-slate-700">
            {v.cancellation.reason}.{' '}
            {v.cancellation.fee > 0 && v.cancellation.feeReason
              ? `${FEE_REASON_LABEL[v.cancellation.feeReason]} kept: ${formatCurrency(v.cancellation.fee)}.`
              : 'Nothing kept.'}
          </p>
        )}
        {v.invoices.length > 0 && (
          <div className="mt-3">
            <ItemInvoiceButton purpose="home_visit" referenceId={v.id} />
          </div>
        )}
      </Card>

      {v.feedback && (
        <Card icon={Star} title="Patient's rating">
          <Stars rating={v.feedback.rating} />
          <p className="mt-2 text-sm break-words whitespace-pre-wrap text-slate-700">
            {v.feedback.comment ?? 'No comment.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Given {formatMoment(v.feedback.at)} · only the hospital sees this
          </p>
        </Card>
      )}

      <Card icon={History} title="Timeline">
        <ol className="space-y-2 text-sm">
          {v.timeline.map((e, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-36 shrink-0 text-xs text-slate-500">{formatMoment(e.at)}</span>
              <span className="text-slate-800">
                {EVENT_LABEL[e.type] ?? e.type}
                <span className="text-slate-500"> · {e.by}</span>
                {e.note && <span className="block text-xs text-slate-500">{e.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </>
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
