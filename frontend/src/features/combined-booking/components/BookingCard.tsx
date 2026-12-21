import { ChevronRight, FlaskConical, MapPin, Stethoscope, Ticket, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Badge } from '@/components/ui';
import { AppointmentStatusBadge } from '@/features/appointments';
import { ForMemberTag } from '@/features/family';
import { BookingStatusBadge } from '@/features/home-collection';
import { HomeVisitStatusBadge } from '@/features/home-visits';
import { LabOrderStatusBadge } from '@/features/lab-orders';
import { clockTime, formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import type { CombinedBooking } from '@/types/api';

import { bookingPath } from '../paths';
import { BOOKING_STATUS, countTests, DOCTOR_PART, heldUntil, TESTS_PART, testsOf } from '../status';

const day = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** A doctor and lab tests booked together, in a list: both parts with their own status. */
export function BookingCard({ booking: b }: { booking: CombinedBooking }) {
  const { appointment: a, labOrder: o, homeVisit: v, homeCollection: c } = b;
  const status = BOOKING_STATUS[b.status];
  const holdUntil = heldUntil(b);
  return (
    <article className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:border-brand-300 hover:shadow-md">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-slate-100 bg-brand-50/50 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">
            {/* The whole card is the link. */}
            <Link to={bookingPath(b.id)} className="after:absolute after:inset-0 focus-visible:outline-none">
              {b.doctorAt === 'hospital' ? 'Doctor visit' : DOCTOR_PART[b.doctorAt]} +{' '}
              {TESTS_PART[b.testsAt].toLowerCase()}
            </Link>
          </h3>
          <p className="flex flex-wrap gap-x-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Ticket className="size-3.5" aria-hidden="true" />
              {b.bookingNo}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden="true" />
              {b.branch.name}
            </span>
          </p>
        </div>
        <Badge tone={status.tone} icon={status.icon}>
          {status.label}
        </Badge>
      </header>
      <div className="space-y-3 px-4 py-4 sm:px-5">
        {b.forMember && <ForMemberTag member={b.forMember} />}
        <Line
          icon={Stethoscope}
          title={a.doctor.name}
          badge={
            v ? <HomeVisitStatusBadge visit={v} /> : <AppointmentStatusBadge appointment={a} forPatient />
          }
        >
          {day(a.date)}, {formatTimeOfDay(a.time)}
          {b.doctorAt === 'hospital' ? ` · Token ${a.token}` : ` · ${DOCTOR_PART[b.doctorAt]}`}
        </Line>
        <Line
          icon={FlaskConical}
          title={countTests(testsOf(b).length)}
          badge={
            o ? (
              <LabOrderStatusBadge status={o.status} />
            ) : (
              c && <BookingStatusBadge status={c.status} patient />
            )
          }
        >
          {o
            ? `Sample on ${day(o.date)}`
            : c && `Collected at home on ${day(c.date)}, from ${formatTimeOfDay(c.slotStart)}`}
        </Line>
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-sm sm:px-5">
        <span className={b.money.due > 0 ? 'font-medium text-amber-700' : 'text-slate-600'}>
          {b.money.due > 0 ? (
            holdUntil ? (
              `Pay ${formatCurrency(b.money.due)} by ${clockTime(holdUntil)} to confirm`
            ) : (
              `${formatCurrency(b.money.due)} to pay`
            )
          ) : b.money.refundPending > 0 ? (
            `${formatCurrency(b.money.refundPending)} refund on its way`
          ) : (
            <span className="flex flex-wrap gap-x-2 gap-y-0.5" aria-label="Payment">
              {paidFor(b).map((p, i) => (
                <span key={p.text} className={p.paid ? 'text-emerald-700' : undefined}>
                  {i > 0 && <span className="mr-2 text-slate-300">·</span>}
                  {p.text}
                </span>
              ))}
            </span>
          )}
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-brand-700">
          View booking
          <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </footer>
    </article>
  );
}

/** Each part with what was paid for it, or why nothing was: "Lab tests ₹350 paid · Doctor visit not charged". */
function paidFor(b: CombinedBooking): { text: string; paid: boolean }[] {
  const { appointment: a, labOrder: o, homeVisit: v, homeCollection: c } = b;
  const parts = [
    {
      label: b.doctorAt === 'hospital' ? 'Doctor visit' : DOCTOR_PART[b.doctorAt],
      amount: v ? v.total : a.fee,
      status: v ? v.paymentStatus : a.paymentStatus,
      dropped: v
        ? ['cancelled', 'expired'].includes(v.status)
        : ['cancelled', 'no_show', 'expired'].includes(a.status),
    },
    o
      ? { label: 'Lab tests', amount: o.total, status: o.paymentStatus, dropped: o.status === 'cancelled' }
      : {
          label: TESTS_PART.home,
          amount: c?.total ?? 0,
          status: c?.paymentStatus ?? 'unpaid',
          dropped: ['cancelled', 'rejected', 'expired'].includes(c?.status ?? ''),
        },
  ];
  return parts.map(({ label, amount, status, dropped }) => {
    if (status === 'paid') return { text: `${label} ${formatCurrency(amount)} paid`, paid: true };
    if (status.includes('refund')) return { text: `${label} refunded`, paid: false };
    if (status === 'waived' || amount === 0) return { text: `${label} free`, paid: false };
    return {
      text: dropped ? `${label} not charged` : `${label} ${formatCurrency(amount)} to pay`,
      paid: false,
    };
  });
}

function Line({
  icon: Icon,
  title,
  badge,
  children,
}: {
  icon: LucideIcon;
  title: string;
  badge: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
        <Icon className="size-4.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3">
          <p className="font-medium text-slate-900">{title}</p>
          {badge}
        </div>
        <p className="text-sm text-slate-500">{children}</p>
      </div>
    </div>
  );
}
