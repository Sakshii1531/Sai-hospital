import { CalendarDays, FileText, FolderHeart, MapPin, Pill, Plus, Video } from 'lucide-react';
import { Link } from 'react-router';

import { EmptyState } from '@/components/feedback';
import { Avatar, Badge, Button, Panel } from '@/components/ui';
import { formatCurrency, formatDate, formatTime } from '@/lib/format';

import { appointmentStatus, reportStatus } from '../status';
import type { BillingSummary, LabReport, PatientAppointment, Prescription } from '../types';

const rowClass = 'flex items-center gap-3.5 border-t border-slate-100 py-3.5';

export function NextAppointmentCard({ appointment }: { appointment: PatientAppointment | null }) {
  if (!appointment) {
    return (
      <div className="flex flex-col items-start justify-center gap-4 rounded-2xl bg-brand-600 p-6 text-white">
        <p className="text-lg font-semibold">No upcoming appointments</p>
        <Link to="/book" className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-brand-700">
          Book an appointment
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5 rounded-2xl bg-brand-600 p-5 text-white sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold tracking-wider text-brand-100 uppercase">
          Next appointment
        </span>
        {appointment.token && (
          <span className="rounded-full bg-brand-700 px-3 py-1 text-xs font-semibold">
            Token {appointment.token}
          </span>
        )}
      </div>
      <div className="flex items-center gap-4">
        <Avatar name={appointment.doctorName} size="lg" />
        <div>
          <p className="text-xl font-bold">{appointment.doctorName}</p>
          <p className="text-sm text-brand-100">{appointment.department}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-medium">
        <span className="flex items-center gap-2">
          <CalendarDays className="size-4" aria-hidden="true" />
          {formatDate(appointment.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
          {formatTime(appointment.startsAt)}
        </span>
        <span className="flex items-center gap-2">
          <MapPin className="size-4" aria-hidden="true" />
          {appointment.location}
        </span>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button className="bg-white text-brand-700 hover:bg-brand-50">View details</Button>
        <Button variant="ghost" className="border border-brand-300 text-white hover:bg-brand-700">
          Reschedule
        </Button>
      </div>
    </div>
  );
}

const quickActions = [
  {
    to: '/book',
    title: 'Book appointment',
    sub: 'Find a doctor',
    icon: Plus,
    tone: 'bg-brand-50 text-brand-700',
  },
  { to: '/book', title: 'Video consult', sub: 'Talk from home', icon: Video, tone: 'bg-sky-50 text-sky-700' },
  {
    to: '/prescriptions',
    title: 'Medicines',
    sub: 'Refill & orders',
    icon: Pill,
    tone: 'bg-green-50 text-green-700',
  },
  {
    to: '/reports',
    title: 'Health records',
    sub: 'Reports & files',
    icon: FolderHeart,
    tone: 'bg-orange-50 text-orange-700',
  },
];

export function QuickActions() {
  return (
    <div className="grid grid-cols-4 gap-3 sm:grid-cols-2">
      {quickActions.map(({ to, title, sub, icon: Icon, tone }) => (
        <Link
          key={title}
          to={to}
          className="flex flex-col items-center gap-2 text-center text-xs font-medium text-slate-900 sm:items-start sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:p-4 sm:text-left sm:hover:border-brand-300"
        >
          <span
            className={`flex size-14 items-center justify-center rounded-2xl sm:size-10 sm:rounded-xl ${tone}`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <span className="sm:text-[15px] sm:font-semibold">{title}</span>
          <span className="hidden text-[13px] text-slate-600 sm:-mt-1.5 sm:block">{sub}</span>
        </Link>
      ))}
    </div>
  );
}

export function UpcomingAppointments({ items }: { items: PatientAppointment[] }) {
  return (
    <Panel
      title="Upcoming appointments"
      action={
        <Link to="/book" className="text-sm font-semibold">
          Book new
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState title="No upcoming appointments" />
      ) : (
        items.map((a) => (
          <div key={a.id} className={rowClass}>
            <div className="w-13 shrink-0 rounded-xl bg-slate-100 py-1.5 text-center">
              <p className="text-xs font-semibold text-slate-600 uppercase">
                {formatDate(a.startsAt, { month: 'short' })}
              </p>
              <p className="text-xl font-bold">{formatDate(a.startsAt, { day: 'numeric' })}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{a.doctorName}</p>
              <p className="truncate text-[13px] text-slate-600">
                {a.department} · {formatTime(a.startsAt)} · {a.location}
              </p>
            </div>
            <Badge tone={appointmentStatus[a.status].tone}>{appointmentStatus[a.status].label}</Badge>
          </div>
        ))
      )}
    </Panel>
  );
}

export function LabReports({ items }: { items: LabReport[] }) {
  return (
    <Panel
      title="Lab reports"
      action={
        <Link to="/reports" className="text-sm font-semibold">
          View all
        </Link>
      }
    >
      {items.map((r) => (
        <div key={r.id} className={rowClass}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <FileText className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{r.name}</p>
            <p className="text-[13px] text-slate-600">Collected {formatDate(r.collectedAt)}</p>
          </div>
          <Badge tone={reportStatus[r.status].tone}>{reportStatus[r.status].label}</Badge>
        </div>
      ))}
    </Panel>
  );
}

export function Prescriptions({ items }: { items: Prescription[] }) {
  return (
    <Panel
      title="Active prescriptions"
      action={
        <Link to="/prescriptions" className="text-sm font-semibold">
          History
        </Link>
      }
    >
      {items.map((p) => (
        <div key={p.id} className="flex justify-between gap-3 border-t border-slate-100 py-3.5">
          <div>
            <p className="font-semibold">{p.medicine}</p>
            <p className="text-[13px] text-slate-600">{p.dosage}</p>
          </div>
          <p className="text-[13px] whitespace-nowrap text-slate-600">{p.daysLeft} days left</p>
        </div>
      ))}
    </Panel>
  );
}

export function Billing({ billing }: { billing: BillingSummary }) {
  return (
    <Panel title="Bills & payments">
      <div className="mt-2 flex flex-col gap-3.5">
        <div className="rounded-xl bg-orange-50 p-4">
          <p className="text-[13px] font-semibold text-orange-800">Outstanding balance</p>
          <p className="mt-1 text-3xl font-bold">{formatCurrency(billing.outstanding)}</p>
          <p className="text-[13px] text-orange-900">
            Invoice {billing.invoiceNo} · due {formatDate(billing.dueDate)}
          </p>
        </div>
        <Button disabled={billing.outstanding === 0}>Pay now</Button>
        {billing.lastPayment && (
          <p className="text-[13px] text-slate-600">
            Last paid {formatCurrency(billing.lastPayment.amount)} on {formatDate(billing.lastPayment.paidAt)}{' '}
            · {billing.lastPayment.method}
          </p>
        )}
      </div>
    </Panel>
  );
}
