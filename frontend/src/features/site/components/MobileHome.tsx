import {
  BadgePercent,
  CalendarClock,
  CalendarPlus,
  ChevronRight,
  FileText,
  FlaskConical,
  MapPin,
  Phone,
  Search,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { Avatar } from '@/components/ui';
import { site } from '@/config/site';
import { useMyAppointments } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useDepartments } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { useContacts } from '@/features/settings';
import { usePlans } from '@/features/memberships';
import { FaqSection } from '@/features/faqs';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const bookPath = (d: Doctor) =>
  `/app/book?${new URLSearchParams({ branchId: d.branch.id, departmentId: d.department.id, doctorId: d.id })}`;

function Block({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {to && (
          <Link
            to={to}
            className="inline-flex min-h-10 items-center gap-0.5 text-sm font-medium text-brand-700"
          >
            See all
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const ACTIONS: Array<{ to: string; label: string; icon: LucideIcon }> = [
  { to: '/app/book', label: 'Book visit', icon: CalendarPlus },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope },
  { to: '/tests', label: 'Lab tests', icon: FlaskConical },
  { to: '/app/lab-orders', label: 'Reports', icon: FileText },
];

function NextVisit() {
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  const upcoming = useMyAppointments({ page: 1, limit: 3, scope: 'upcoming' }, { enabled: isPatient });
  if (!isPatient) return null;
  const next = upcoming.data?.items.find((a) => a.status === 'booked' || a.status === 'checked_in');
  if (!next) return null;
  return (
    <Link
      to="/app/appointments"
      className="flex items-center gap-3.5 rounded-2xl bg-brand-600 p-4 text-white active:bg-brand-700"
    >
      <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-white/15">
        <span className="text-[10px] font-semibold uppercase">
          {formatDate(next.date, { month: 'short' })}
        </span>
        <span className="text-lg leading-none font-semibold">
          {formatDate(next.date, { day: 'numeric' })}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-brand-100">Your next visit</span>
        <span className="block truncate font-semibold">{next.doctor.name}</span>
        <span className="flex items-center gap-1 text-sm text-brand-100">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {formatTimeOfDay(next.time)} · Token {next.token}
        </span>
      </span>
      <ChevronRight className="size-5 text-brand-200" aria-hidden="true" />
    </Link>
  );
}

/** The website's home screen on phones and tablets: an app home, not a shrunken web page. */
export function MobileHome() {
  const { emergencyPhone } = useContacts();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const departments = useDepartments({ page: 1, limit: 6 });
  const doctors = useDoctors({ page: 1, limit: 4 });
  const plans = usePlans({ page: 1, limit: 10, isActive: 'true' });
  const cheapest = plans.data?.items.length ? Math.min(...plans.data.items.map((p) => p.price)) : undefined;

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 pt-4 pb-6">
      <div className="space-y-4">
        <div>
          <p className="text-sm text-slate-500">{greeting()}</p>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">
            {user ? `Hello, ${user.name.split(' ')[0]}` : `Welcome to ${site.name}`}
          </h1>
        </div>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(search.trim() ? `/doctors?search=${encodeURIComponent(search.trim())}` : '/doctors');
          }}
        >
          <label className="flex h-12 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
            <Search className="size-5 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              aria-label="Search doctors or specialities"
              placeholder="Search doctors or specialities"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-slate-400"
            />
          </label>
        </form>
      </div>

      <NextVisit />

      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2.5">
        {ACTIONS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white px-1 py-3.5 text-center text-xs font-medium text-slate-800 active:bg-slate-50"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            {label}
          </Link>
        ))}
      </nav>

      {(departments.data?.items.length ?? 0) > 0 && (
        <Block title="Specialities" to="/doctors">
          <div className="grid grid-cols-2 gap-2.5">
            {departments.data!.items.map((d) => (
              <Link
                key={d.id}
                to={`/doctors?departmentId=${d.id}`}
                className="flex min-h-16 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 active:bg-slate-50"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Stethoscope className="size-5" aria-hidden="true" />
                </span>
                <span className="line-clamp-2 text-sm leading-snug font-medium text-slate-900">{d.name}</span>
              </Link>
            ))}
          </div>
        </Block>
      )}

      {(doctors.data?.items.length ?? 0) > 0 && (
        <Block title="Our doctors" to="/doctors">
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {doctors.data!.items.map((d) => (
              <li key={d.id}>
                <Link to={bookPath(d)} className="flex items-center gap-3 p-3.5 active:bg-slate-50">
                  <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{d.name}</span>
                    <span className="block truncate text-sm text-brand-700">{d.department.name}</span>
                    <span className="block text-xs text-slate-500">
                      {d.experienceYears} yrs · {formatCurrency(d.consultationFee)}
                    </span>
                  </span>
                  <span className="inline-flex h-9 shrink-0 items-center rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white">
                    Book
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {cheapest !== undefined && (
        <Link
          to="/membership"
          className="flex items-center gap-3.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 active:bg-amber-100"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
            <BadgePercent className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">Save with a membership</span>
            <span className="block text-sm text-slate-600">Plans from {formatCurrency(cheapest)}</span>
          </span>
          <ChevronRight className="size-5 text-amber-700" aria-hidden="true" />
        </Link>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <a
          href={`tel:${emergencyPhone}`}
          className="flex flex-col gap-2 rounded-2xl bg-red-600 p-4 text-white active:bg-red-700"
        >
          <Phone className="size-5" aria-hidden="true" />
          <span className="text-sm font-semibold">Emergency</span>
          <span className="truncate text-xs text-red-100">Call 24×7</span>
        </a>
        <Link
          to="/contact"
          className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 active:bg-slate-50"
        >
          <MapPin className="size-5 text-brand-700" aria-hidden="true" />
          <span className="text-sm font-semibold text-slate-900">Find us</span>
          <span className="text-xs text-slate-500">Branches & directions</span>
        </Link>
      </div>
      <FaqSection />
    </div>
  );
}
