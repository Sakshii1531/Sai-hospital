import {
  ArrowRight,
  BadgePercent,
  CalendarClock,
  CalendarPlus,
  ChevronRight,
  Clock,
  FileText,
  FlaskConical,
  Hash,
  MapPin,
  Receipt,
  ShieldCheck,
  Stethoscope,
  UserRoundPen,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Avatar, buttonStyles } from '@/components/ui';
import { AppointmentStatusBadge, LiveQueueLine } from '@/features/appointments';
import { LabOrderStatusBadge } from '@/features/lab-orders';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import type { Appointment, LabOrder, Membership, User } from '@/types/api';

/** White section with a title row and an optional "see all" link. */
export function Section({
  title,
  to,
  linkLabel = 'See all',
  children,
  className,
}: {
  title: string;
  to?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-xl border border-slate-200 bg-white', className)}>
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
        <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
        {to && (
          <Link
            to={to}
            className="inline-flex items-center gap-0.5 text-sm font-medium text-brand-700 hover:text-brand-800"
          >
            {linkLabel}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="px-4 pb-4 sm:px-5">{children}</div>
    </section>
  );
}

function EmptyLine({ icon: Icon, text, action }: { icon: typeof Clock; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <p className="text-sm text-slate-500">{text}</p>
      {action}
    </div>
  );
}

/** The next visit, front and centre. */
export function NextAppointmentCard({ appointment: a }: { appointment?: Appointment }) {
  if (!a) {
    return (
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white sm:p-6">
        <Stethoscope
          className="absolute -right-4 -bottom-6 size-36 text-white/10"
          strokeWidth={1.25}
          aria-hidden="true"
        />
        <p className="text-xs font-medium tracking-wide text-brand-100 uppercase">No upcoming visits</p>
        <p className="mt-1.5 max-w-sm text-lg font-semibold">
          Book a consultation with one of our specialists
        </p>
        <Link
          to="/book-appointment"
          className="relative mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          <CalendarPlus className="size-4" aria-hidden="true" />
          Book appointment
        </Link>
      </div>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white sm:p-6">
      <Stethoscope
        className="absolute -right-4 -bottom-6 size-36 text-white/10"
        strokeWidth={1.25}
        aria-hidden="true"
      />
      <div className="relative flex items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-brand-100 uppercase">Next appointment</p>
        <span className="inline-flex items-center gap-1 text-sm font-semibold">
          <Hash className="size-3.5 text-brand-200" aria-hidden="true" />
          Token {a.token}
        </span>
      </div>
      <div className="relative mt-4 flex items-center gap-3.5">
        <Avatar name={a.doctor.name} size="lg" className="bg-white/15 text-white ring-white/30" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{a.doctor.name}</p>
          <p className="truncate text-sm text-brand-100">{a.department.name}</p>
        </div>
      </div>
      <dl className="relative mt-4 grid gap-2 rounded-xl bg-black/15 p-3 text-sm sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <dt className="sr-only">When</dt>
          <CalendarClock className="size-4 shrink-0 text-brand-200" aria-hidden="true" />
          <dd>
            {formatDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
            {formatTimeOfDay(a.time)}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Where</dt>
          <MapPin className="size-4 shrink-0 text-brand-200" aria-hidden="true" />
          <dd className="truncate">{a.branch.name}</dd>
        </div>
      </dl>
      <LiveQueueLine appointment={a} className="relative mt-3" />
      <Link
        to="/my-appointments"
        className="relative mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:underline"
      >
        Manage appointment
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

const QUICK_ACTIONS = [
  { to: '/book-appointment', label: 'Book visit', icon: CalendarPlus, tone: 'bg-brand-50 text-brand-700' },
  { to: '/order-tests', label: 'Lab tests', icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  { to: '/my-reports', label: 'Reports', icon: FileText, tone: 'bg-sky-50 text-sky-700' },
  { to: '/my-bills', label: 'Bills', icon: Receipt, tone: 'bg-amber-50 text-amber-700' },
];

export function QuickActions() {
  return (
    <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2 sm:gap-3">
      {QUICK_ACTIONS.map(({ to, label, icon: Icon, tone }) => (
        <Link
          key={to}
          to={to}
          className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-center text-xs font-medium text-slate-800 transition-colors hover:border-brand-200 hover:bg-brand-50/30 sm:flex-row sm:p-4 sm:text-left sm:text-sm"
        >
          <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tone)}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function DateBlock({ date }: { date: string }) {
  return (
    <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-slate-200 bg-slate-50 py-1">
      <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
        {formatDate(date, { month: 'short' })}
      </span>
      <span className="text-lg leading-tight font-semibold text-slate-900">
        {formatDate(date, { day: 'numeric' })}
      </span>
    </div>
  );
}

export function UpcomingVisits({ items }: { items: Appointment[] }) {
  return (
    <Section title="Upcoming visits" to="/my-appointments">
      {items.length === 0 ? (
        <EmptyLine icon={CalendarClock} text="Nothing else scheduled." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <DateBlock date={a.date} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{a.doctor.name}</p>
                <p className="flex items-center gap-1 truncate text-xs text-slate-500">
                  <Clock className="size-3 shrink-0" aria-hidden="true" />
                  {formatTimeOfDay(a.time)} · {a.department.name}
                </p>
              </div>
              <AppointmentStatusBadge appointment={a} forPatient />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function RecentLabOrders({ items }: { items: LabOrder[] }) {
  return (
    <Section title="Lab orders" to="/my-reports">
      {items.length === 0 ? (
        <EmptyLine
          icon={FlaskConical}
          text="No lab tests ordered yet."
          action={
            <Link to="/order-tests" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
              Browse tests
            </Link>
          }
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((o) => (
            <li key={o.id}>
              <Link to="/my-reports" className="flex items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                  <FlaskConical className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {o.items.map((i) => i.name).join(', ')}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(o.date, { day: 'numeric', month: 'short' })} · {formatCurrency(o.total)}
                  </p>
                </div>
                <LabOrderStatusBadge status={o.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function MembershipSummary({
  membership,
  cheapestPlan,
}: {
  membership?: Membership;
  cheapestPlan?: number;
}) {
  if (membership) {
    return (
      <Link
        to="/my-membership"
        className="flex items-center gap-3.5 rounded-xl border border-brand-200 bg-brand-50 p-4 hover:bg-brand-100/60"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">{membership.plan.name} member</span>
          <span className="block text-sm text-slate-600">
            Valid until {membership.endsAt && formatDate(membership.endsAt)}
            {membership.freeConsultationsLeft > 0 &&
              ` · ${membership.freeConsultationsLeft} free visits left`}
          </span>
        </span>
        <ChevronRight className="size-5 text-brand-700" aria-hidden="true" />
      </Link>
    );
  }
  if (cheapestPlan === undefined) return null;
  return (
    <Link
      to="/my-membership"
      className="flex items-center gap-3.5 rounded-xl border border-amber-200 bg-amber-50 p-4 hover:bg-amber-100/60"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
        <BadgePercent className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-slate-900">Save with a membership</span>
        <span className="block text-sm text-slate-600">
          Discounts on visits and tests, from {formatCurrency(cheapestPlan)}
        </span>
      </span>
      <ChevronRight className="size-5 text-amber-700" aria-hidden="true" />
    </Link>
  );
}

/** Nudges the patient to fill in the details doctors need. */
export function ProfilePrompt({ user }: { user: User }) {
  const missing = [
    !user.phone && 'phone number',
    !user.dateOfBirth && 'date of birth',
    !user.bloodGroup && 'blood group',
    !user.emergencyContactPhone && 'emergency contact',
  ].filter((x): x is string => Boolean(x));
  if (missing.length === 0) return null;
  const done = 4 - missing.length;
  return (
    <Link
      to="/my-profile"
      className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-200"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
        <UserRoundPen className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-slate-900">Complete your health profile</span>
        <span className="block truncate text-sm text-slate-600">Add your {missing.join(', ')}</span>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
          <span className="block h-full rounded-full bg-sky-500" style={{ width: `${(done / 4) * 100}%` }} />
        </span>
      </span>
      <ChevronRight className="size-5 text-slate-400" aria-hidden="true" />
    </Link>
  );
}
