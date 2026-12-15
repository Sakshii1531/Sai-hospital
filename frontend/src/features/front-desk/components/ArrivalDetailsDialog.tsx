import {
  Banknote,
  Building2,
  CalendarDays,
  CalendarPlus,
  CircleCheck,
  Clock,
  Download,
  FlaskConical,
  Hash,
  Mail,
  Phone,
  Receipt,
  Repeat,
  Stethoscope,
  TestTube,
  Ticket,
  UserCheck,
  UserRound,
  Wallet,
} from 'lucide-react';

import { Alert, Avatar, Badge, Button, buttonStyles, Modal, Spinner } from '@/components/ui';
import { DetailCard, DetailNote, DetailRow, PriorityBadge, Timeline } from '@/features/appointments';
import { ageFrom, RELATION_LABEL } from '@/features/family';
import { ItemPaymentBadge, PAYMENT_METHOD_LABEL, REFUND_STATUS } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate, formatMoment, formatTimeOfDay, slotLength, telLink } from '@/lib/format';
import type { DeskArrival, DeskArrivalDetails, DeskVisit } from '@/types/api';

import { useDeskArrival } from '../api';
import { hasInvoice, LAB_STATE, testCount, VISIT_STATE } from '../desk';

interface Actions {
  busy: boolean;
  onCheckIn: (arrival: DeskArrival) => void;
  onCollect: (arrival: DeskArrival) => void;
  onGiveBack: (arrival: DeskArrival) => void;
  onInvoice: (arrival: DeskArrival) => void;
}

/** One booking in full, for the reception: patient, parts and money. Closed when `arrival` is null. */
export function ArrivalDetailsDialog({
  arrival,
  branchId,
  onClose,
  ...actions
}: {
  /** The list's copy, shown at once while the rest loads. */
  arrival: DeskArrival | null;
  branchId?: string;
  onClose: () => void;
} & Actions) {
  return (
    <Modal open={arrival !== null} onClose={onClose} title="Booking details" size="lg">
      {arrival && <Details initial={arrival} branchId={branchId} onClose={onClose} {...actions} />}
    </Modal>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dayName = (date: string) =>
  formatDate(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function Details({
  initial,
  branchId,
  onClose,
  busy,
  onCheckIn,
  onCollect,
  onGiveBack,
  onInvoice,
}: { initial: DeskArrival; branchId?: string; onClose: () => void } & Actions) {
  const query = useDeskArrival(initial.id, branchId);
  const d = query.data;
  const a = d ?? initial;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-brand-100 bg-brand-50/70 p-4">
        <Avatar name={a.name} size="lg" className="bg-brand-600 text-white" />
        <div className="min-w-0 flex-1">
          <p className="text-lg leading-tight font-semibold break-words text-slate-900">
            {a.name}
            {a.visit && <PriorityBadge priority={a.visit.priority} />}
          </p>
          {a.bookedUnder && <p className="mt-0.5 text-slate-600">Booked by {a.bookedUnder}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Ticket className="size-4 text-brand-600" aria-hidden="true" />
              {a.bookingNo}
            </span>
            {d && (
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="size-4 text-brand-600" aria-hidden="true" />
                {d.branch.name}
              </span>
            )}
            {a.partlyDone && <Badge tone="info">Partly done</Badge>}
          </p>
        </div>
        {a.phone && (
          <a
            href={telLink(a.phone)}
            aria-label={`Call ${a.bookedUnder ?? a.name}`}
            className={buttonStyles({ variant: 'secondary' })}
          >
            <Phone className="size-4" aria-hidden="true" />
            Call
          </a>
        )}
      </div>

      {a.visit?.validUntil && (
        <DetailNote icon={Clock}>
          Missed, but can still be checked in until{' '}
          <strong className="font-semibold">{formatDate(a.visit.validUntil)}</strong>
        </DetailNote>
      )}
      {query.isError && (
        <Alert tone="error">
          The rest of the details could not be loaded. {getErrorMessage(query.error)}
        </Alert>
      )}
      {query.isPending && <Spinner className="mx-auto size-5 text-brand-600" />}
      {d && <Cards arrival={d} />}

      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        {hasInvoice(a) && (
          <Button variant="secondary" onClick={() => onInvoice(a)}>
            <Download className="size-4" aria-hidden="true" />
            Invoice
          </Button>
        )}
        {a.refundDue > 0 && (
          <Button variant="secondary" disabled={busy} onClick={() => onGiveBack(a)}>
            <Banknote className="size-4" aria-hidden="true" />
            Give back {formatCurrency(a.refundDue)}
          </Button>
        )}
        {a.due > 0 && (
          <Button variant="secondary" onClick={() => onCollect(a)}>
            <Wallet className="size-4" aria-hidden="true" />
            Collect {formatCurrency(a.due)}
          </Button>
        )}
        {a.canCheckIn && (
          <Button disabled={busy} onClick={() => onCheckIn(a)}>
            <UserCheck className="size-4" aria-hidden="true" />
            Check in
          </Button>
        )}
      </div>
    </div>
  );
}

/** What one part costs, whether that is paid, and how. */
function Price({
  label,
  details: p,
  total,
  payment,
}: {
  label: string;
  details: { full: number; discount: number; paid?: NonNullable<DeskArrivalDetails['visitDetails']>['paid'] };
  total: number;
  payment: DeskVisit['payment'];
}) {
  return (
    <div className="space-y-3.5 border-t border-dashed border-slate-200 pt-3">
      <dl className="space-y-1.5">
        {p.discount > 0 && (
          <>
            <div className="flex justify-between gap-4 text-slate-600">
              <dt>{label}</dt>
              <dd className="tabular-nums">{formatCurrency(p.full)}</dd>
            </div>
            <div className="flex justify-between gap-4 text-emerald-700">
              <dt>Discount</dt>
              <dd className="tabular-nums">− {formatCurrency(p.discount)}</dd>
            </div>
          </>
        )}
        <div className="flex items-center justify-between gap-4 font-semibold text-slate-900">
          <dt className="flex flex-wrap items-center gap-x-3">
            {p.discount > 0 ? 'Total' : label}
            <ItemPaymentBadge status={payment === 'nothing_to_pay' ? 'waived' : payment} />
          </dt>
          <dd className="tabular-nums">{formatCurrency(total)}</dd>
        </div>
      </dl>
      {p.paid && (
        <DetailRow
          icon={Receipt}
          label="Payment"
          note={[formatMoment(p.paid.at), p.paid.takenBy && `taken by ${p.paid.takenBy}`]
            .filter(Boolean)
            .join(' · ')}
        >
          {PAYMENT_METHOD_LABEL[p.paid.method]}
          {p.paid.together && ' · visit and lab tests together'}
          {p.paid.invoiceNo && (
            <span className="block text-xs font-normal text-slate-500">Invoice {p.paid.invoiceNo}</span>
          )}
        </DetailRow>
      )}
    </div>
  );
}

function Cards({ arrival: d }: { arrival: DeskArrivalDetails }) {
  const { visit, visitDetails: vd, lab, labDetails: ld } = d;
  const personal = [d.dateOfBirth && `${ageFrom(d.dateOfBirth)} years`, d.gender && capital(d.gender)]
    .filter(Boolean)
    .join(' · ');
  const missing = [
    !d.phone && 'phone',
    !d.email && 'email',
    !d.dateOfBirth && 'date of birth',
    !d.gender && 'gender',
  ].filter(Boolean);
  const booked = vd ?? ld;

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="space-y-4">
        {visit && vd && (
          <DetailCard
            title="Doctor visit"
            aside={
              <Badge tone={VISIT_STATE[visit.state].tone} icon={VISIT_STATE[visit.state].icon}>
                {VISIT_STATE[visit.state].label}
              </Badge>
            }
          >
            <DetailRow icon={Stethoscope} label="Doctor" note={visit.department.name}>
              {visit.doctor.name}
            </DetailRow>
            <DetailRow
              icon={CalendarDays}
              label="Date & time"
              note={slotLength({ startsAt: visit.startsAt, endsAt: vd.endsAt })}
            >
              {dayName(visit.date)}, {formatTimeOfDay(visit.time)}
            </DetailRow>
            <DetailRow icon={Hash} label="Token">
              {visit.token}
            </DetailRow>
            <Price
              label="Consultation fee"
              details={{ full: vd.baseFee, discount: vd.discount, paid: vd.paid }}
              total={visit.fee}
              payment={visit.payment}
            />
          </DetailCard>
        )}
        {lab && ld && (
          <DetailCard
            title="Lab tests"
            aside={
              <Badge tone={LAB_STATE[lab.state].tone} icon={LAB_STATE[lab.state].icon}>
                {LAB_STATE[lab.state].label}
              </Badge>
            }
          >
            <DetailRow
              icon={FlaskConical}
              label={`Order ${lab.orderNo}`}
              note={lab.fastingHours ? `Needs ${lab.fastingHours} hours of fasting` : undefined}
            >
              {lab.tests > 0 ? testCount(lab.tests) : 'All tests cancelled'}
            </DetailRow>
            <DetailRow
              icon={CalendarDays}
              label="Sample date"
              note={
                lab.validUntil && lab.state === 'expected'
                  ? `Missed that day: can still come until ${dayName(lab.validUntil)}`
                  : lab.state === 'expired'
                    ? 'Never came within the validity days: the booking expired'
                    : undefined
              }
            >
              {dayName(lab.date)}
              {lab.collectionWindow === 'fasting_morning' && ', morning (fasting)'}
              {lab.collectionWindow === 'anytime' && ', any time in lab hours'}
            </DetailRow>
            {lab.ticketNo !== undefined && (
              <DetailRow icon={Hash} label="Lab ticket">
                {lab.ticketNo}
              </DetailRow>
            )}
            <Price
              label="Tests"
              details={{ full: ld.subtotal, discount: ld.discount, paid: ld.paid }}
              total={lab.total}
              payment={lab.payment}
            />
          </DetailCard>
        )}
      </div>
      <div className="space-y-4">
        <DetailCard title="Patient">
          {d.relation && d.bookedUnder && (
            <DetailRow
              icon={UserRound}
              label="Account holder"
              note={`Relation: ${RELATION_LABEL[d.relation]}`}
            >
              {d.bookedUnder}
            </DetailRow>
          )}
          {personal && (
            <DetailRow
              icon={UserRound}
              label="Age & gender"
              note={d.dateOfBirth && `Born ${formatDate(d.dateOfBirth)}`}
            >
              {personal}
            </DetailRow>
          )}
          {d.phone && (
            <DetailRow icon={Phone} label="Phone">
              <a href={telLink(d.phone)} className="text-brand-700 hover:underline">
                {d.phone}
              </a>
            </DetailRow>
          )}
          {d.email && (
            <DetailRow icon={Mail} label="Email">
              <a href={`mailto:${d.email}`} className="text-brand-700 hover:underline">
                {d.email}
              </a>
            </DetailRow>
          )}
          {missing.length > 0 && (
            <p className="border-t border-dashed border-slate-200 pt-3 text-xs text-slate-500">
              Not given: {missing.join(', ')}
            </p>
          )}
        </DetailCard>
        {d.refunds.length > 0 && (
          <DetailCard title="Refunds">
            {d.refunds.map((r) => (
              <DetailRow
                key={r.id}
                icon={Banknote}
                label={r.label}
                note={`${formatMoment(r.createdAt)} · ${r.method === 'online' ? 'paid online' : 'paid at the hospital'}`}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {formatCurrency(r.amount)}
                  <Badge tone={REFUND_STATUS[r.status].tone}>{REFUND_STATUS[r.status].staffLabel}</Badge>
                </span>
              </DetailRow>
            ))}
          </DetailCard>
        )}
        <DetailCard title="Activity">
          <Timeline
            steps={[
              booked && {
                icon: CalendarPlus,
                title: booked.bookedBy === 'patient' ? 'Booked by the patient' : 'Booked by staff',
                at: booked.createdAt,
              },
              vd?.missedSlotAt && { icon: Clock, title: 'Missed the slot, came later', at: vd.missedSlotAt },
              ld?.checkedInAt && { icon: UserCheck, title: 'Checked in for the lab', at: ld.checkedInAt },
              ld?.sampleCollectedAt && { icon: TestTube, title: 'Sample given', at: ld.sampleCollectedAt },
              vd?.calledAt && { icon: Stethoscope, title: 'Called in to the doctor', at: vd.calledAt },
              vd?.completedAt && { icon: CircleCheck, title: 'Visit completed', at: vd.completedAt },
            ]}
          />
          {vd && vd.rescheduleCount > 0 && (
            <p className="flex items-start gap-2 border-t border-dashed border-slate-200 pt-3 text-xs text-slate-600">
              <Repeat className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                Rescheduled {vd.rescheduleCount} time{vd.rescheduleCount === 1 ? '' : 's'}
                {vd.originalStartsAt && `. First booked for ${formatMoment(vd.originalStartsAt)}`}
              </span>
            </p>
          )}
        </DetailCard>
      </div>
    </div>
  );
}
