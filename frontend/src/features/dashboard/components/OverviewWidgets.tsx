import { useState } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '@/components/feedback';
import { Avatar, Panel, Stat, StatGroup } from '@/components/ui';
import {
  AppointmentStatusBadge,
  AppointmentActionButton,
  appointmentActions,
  PriorityBadge,
  TokenTag,
  VideoTag,
  useSetAppointmentStatus,
} from '@/features/appointments';
import { cn } from '@/lib/cn';
import { PAYMENT_METHOD_LABEL } from '@/features/payments';
import { formatCurrency, formatTimeOfDay } from '@/lib/format';
import type { AppointmentStatus } from '@/types/api';

import type { AdminOverview } from '../api';

export function KpiCards({ kpis, revenueToday }: Pick<AdminOverview, 'kpis' | 'revenueToday'>) {
  const cards = [
    {
      label: "Today's appointments",
      value: kpis.appointmentsToday.toLocaleString('en-IN'),
      note: `${kpis.completedToday} completed · ${kpis.cancelledToday} cancelled`,
      to: '/admin/appointments',
    },
    {
      label: 'Waiting now',
      value: kpis.waitingNow.toLocaleString('en-IN'),
      note: 'Booked or checked in',
      to: '/admin/appointments',
    },
    {
      label: 'Received today',
      value: formatCurrency(revenueToday.total),
      note: revenueToday.refunded
        ? `${revenueToday.count} payments · ${formatCurrency(revenueToday.refunded)} refunded`
        : `${revenueToday.count} payments`,
      to: '/admin/payments',
    },
    {
      label: 'Open lab orders',
      value: kpis.openLabOrders.toLocaleString('en-IN'),
      note: 'Awaiting sample or report',
      to: '/admin/lab-orders',
    },
    {
      label: 'Received this month',
      value: formatCurrency(kpis.revenueMonth),
      note: 'Since the 1st, after refunds',
      to: '/admin/payments',
    },
    {
      label: 'Active members',
      value: kpis.activeMemberships.toLocaleString('en-IN'),
      note: 'Membership plans',
      to: '/admin/members',
    },
    {
      label: 'Registered patients',
      value: kpis.totalPatients.toLocaleString('en-IN'),
      note: `${kpis.activeDoctors} active doctors`,
      to: '/admin/patients',
    },
    {
      label: 'Next 7 days',
      value: kpis.upcomingWeek.toLocaleString('en-IN'),
      note: 'Upcoming bookings',
      to: '/admin/appointments',
    },
  ];
  return (
    <StatGroup className="grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <Stat key={c.label} label={c.label} value={c.value} note={c.note} to={c.to} />
      ))}
    </StatGroup>
  );
}

/** Today's takings by payment method. */
export function RevenueToday({ revenue }: { revenue: AdminOverview['revenueToday'] }) {
  const rows = (Object.keys(PAYMENT_METHOD_LABEL) as Array<keyof typeof PAYMENT_METHOD_LABEL>).map((m) => ({
    method: m,
    amount: revenue.byMethod[m] ?? 0,
  }));
  return (
    <Panel
      title="Collections today"
      action={
        <Link to="/admin/payments" className="text-[13px] font-medium text-brand-600 hover:text-brand-700">
          Payments
        </Link>
      }
    >
      {rows.map((r) => (
        <div
          key={r.method}
          className="flex items-center justify-between border-t border-slate-100 py-2 text-[13px]"
        >
          <span className="text-slate-600">{PAYMENT_METHOD_LABEL[r.method]}</span>
          <span className="tabular font-medium">{formatCurrency(r.amount)}</span>
        </div>
      ))}
      <div className="flex items-center justify-between border-t border-slate-200 py-2.5 text-sm font-semibold">
        <span>Total</span>
        <span className="tabular">{formatCurrency(revenue.total)}</span>
      </div>
      {revenue.refunded > 0 && (
        <div className="flex items-center justify-between pb-2 text-[13px] text-slate-600">
          <span>Refunded today</span>
          <span className="tabular">−{formatCurrency(revenue.refunded)}</span>
        </div>
      )}
    </Panel>
  );
}

type Filter = AppointmentStatus | 'all';
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'booked', label: 'Booked' },
  { key: 'checked_in', label: 'Waiting' },
  { key: 'completed', label: 'Completed' },
];

/** Today's queue with the front-desk actions (check in, complete) inline. */
export function TodayAppointments({ items }: { items: AdminOverview['todayAppointments'] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const setStatus = useSetAppointmentStatus();
  // Priority members still waiting (booked / checked in) move to the top; the rest keep time order.
  const waiting = (a: (typeof items)[number]) =>
    a.priority && (a.status === 'booked' || a.status === 'checked_in');
  const visible = (filter === 'all' ? items : items.filter((a) => a.status === filter))
    .slice()
    .sort((a, b) => Number(waiting(b)) - Number(waiting(a)));
  const count = (key: Filter) =>
    key === 'all' ? items.length : items.filter((a) => a.status === key).length;

  return (
    <Panel
      title="Today's appointments"
      action={
        <Link
          to="/admin/appointments"
          className="text-[13px] font-medium text-brand-600 hover:text-brand-700"
        >
          View all
        </Link>
      }
    >
      <div
        className="my-1 inline-flex flex-wrap rounded-md max-sm:flex max-sm:flex-nowrap border border-slate-200 bg-slate-50 p-0.5"
        role="group"
        aria-label="Filter by status"
      >
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded px-2.5 py-1 text-[13px] font-medium max-sm:flex-auto max-sm:px-1 max-sm:text-xs max-sm:whitespace-nowrap',
              filter === f.key
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {f.label} <span className="tabular text-slate-400">{count(f.key)}</span>
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <EmptyState title={items.length ? 'No appointments with this status' : 'No appointments today'} />
      ) : (
        <ul className="mt-1 divide-y divide-slate-100">
          {visible.map((a) => {
            const primary = appointmentActions(a).find(
              (x) => x.status === 'checked_in' || x.status === 'completed',
            );
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <TokenTag appointment={a} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">
                    {a.patient.name}
                    <PriorityBadge priority={a.priority} />
                    {a.mode === 'video' && <VideoTag className="ml-1.5 align-middle max-sm:hidden" />}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {formatTimeOfDay(a.time)} · {a.doctor.name} · {a.department.name}
                  </p>
                </div>
                <AppointmentStatusBadge appointment={a} />
                {primary && (
                  <AppointmentActionButton
                    action={primary}
                    busy={setStatus.isPending && setStatus.variables.id === a.id}
                    onRun={() => setStatus.mutate({ id: a.id, status: primary.status })}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function DoctorsToday({ doctors }: { doctors: AdminOverview['doctorsToday'] }) {
  return (
    <Panel title="Doctors on duty today">
      {doctors.length === 0 ? (
        <p className="py-3 text-[13px] text-slate-500">No OPD scheduled today.</p>
      ) : (
        doctors.map((d) => (
          <div key={d.id} className="flex items-center gap-3 border-t border-slate-100 py-2.5">
            <Avatar name={d.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{d.name}</p>
              <p className="truncate text-xs text-slate-500">
                {d.department} · {d.hours}
              </p>
            </div>
            <div className="tabular text-right text-xs">
              <p className={cn('font-medium', d.waiting > 0 ? 'text-amber-700' : 'text-slate-500')}>
                {d.waiting} waiting
              </p>
              <p className="text-slate-500">{d.completed} seen</p>
            </div>
          </div>
        ))
      )}
    </Panel>
  );
}
