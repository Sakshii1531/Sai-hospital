import {
  ArrowRight,
  BadgePercent,
  Building2,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  FileText,
  FlaskConical,
  Lock,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { buttonStyles } from '@/components/ui';
import { site } from '@/config/site';
import { useMyAppointments } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useBranches } from '@/features/branches';
import { useDepartments } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { PatientPlanList, usePlans } from '@/features/memberships';
import { Container } from '@/layouts/SiteLayout';
import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';

import { DoctorCard } from '../components/DoctorCard';

function SectionHeading({
  eyebrow,
  title,
  text,
  action,
}: {
  eyebrow: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold text-brand-600">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
        {text && <p className="mt-2 text-slate-600">{text}</p>}
      </div>
      {action}
    </div>
  );
}

const linkArrow = 'inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800';

/** Signed-in patients: their next visit, right under the header. */
function WelcomeStrip() {
  const { user } = useAuth();
  const upcoming = useMyAppointments(
    { page: 1, limit: 1, scope: 'upcoming' },
    { enabled: user?.role === 'patient' },
  );
  if (user?.role !== 'patient') return null;
  const next = upcoming.data?.items.find((a) => a.status === 'booked' || a.status === 'checked_in');
  return (
    <div className="border-b border-brand-100 bg-brand-50">
      <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 text-sm">
        <p className="flex items-center gap-2 text-slate-700">
          <CalendarClock className="size-4 text-brand-600" aria-hidden="true" />
          {next ? (
            <span>
              Welcome back, {user.name.split(' ')[0]}. Your next visit:{' '}
              <span className="font-semibold text-slate-900">
                {next.doctor.name},{' '}
                {formatDate(next.date, { weekday: 'short', day: 'numeric', month: 'short' })} at{' '}
                {formatTimeOfDay(next.time)}
              </span>
            </span>
          ) : (
            <span>Welcome back, {user.name.split(' ')[0]}. You have no upcoming visits.</span>
          )}
        </p>
        <Link to="/account" className={linkArrow}>
          My account
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Container>
    </div>
  );
}

function Hero() {
  const navigate = useNavigate();
  const departments = useDepartments({ page: 1, limit: 100 });
  const doctors = useDoctors({ page: 1, limit: 1 });
  const branches = useBranches({ page: 1, limit: 1 });
  const [departmentId, setDepartmentId] = useState('');

  const stats: Array<{ icon: LucideIcon; value?: number; label: string }> = [
    { icon: Stethoscope, value: departments.data?.meta.total, label: 'Specialities' },
    { icon: Users, value: doctors.data?.meta.total, label: 'Doctors' },
    { icon: Building2, value: branches.data?.meta.total, label: 'Branches' },
  ];

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white to-brand-50">
      <Container className="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:py-20">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Trusted care at {site.name}
          </p>
          <h1 className="mt-3 text-4xl leading-[1.1] font-semibold tracking-tight text-slate-900 sm:text-5xl">
            Your health, in <span className="text-brand-600">expert hands</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-600">
            Book a consultation with our specialists, order lab tests and get your reports online, all in one
            place.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/book" className={buttonStyles({ size: 'lg' })}>
              <CalendarCheck className="size-4" aria-hidden="true" />
              Book appointment
            </Link>
            <Link to="/doctors" className={buttonStyles({ size: 'lg', variant: 'secondary' })}>
              <Search className="size-4" aria-hidden="true" />
              Find a doctor
            </Link>
          </div>
          <dl className="mt-10 grid max-w-md grid-cols-3 gap-4">
            {stats.map(({ icon: Icon, value, label }) => (
              <div key={label}>
                <dt className="flex items-center gap-1.5 text-sm text-slate-500">
                  <Icon className="size-4 text-brand-600" aria-hidden="true" />
                  {label}
                </dt>
                <dd className="mt-1 text-2xl font-semibold text-slate-900">{value ?? '–'}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="space-y-4">
          <form
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xl shadow-brand-800/10 sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(departmentId ? `/doctors?departmentId=${departmentId}` : '/doctors');
            }}
          >
            <h2 className="text-lg font-semibold text-slate-900">Find the right doctor</h2>
            <p className="mt-1 text-sm text-slate-500">Choose a speciality to see doctors and their fees.</p>
            <label htmlFor="hero-speciality" className="mt-5 block text-[13px] font-medium text-slate-700">
              Speciality
            </label>
            <select
              id="hero-speciality"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
            >
              <option value="">All specialities</option>
              {(departments.data?.items ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button type="submit" className={cn(buttonStyles({ size: 'lg' }), 'mt-4 w-full')}>
              <Search className="size-4" aria-hidden="true" />
              Show doctors
            </button>
          </form>
          <a
            href={`tel:${site.emergencyPhone}`}
            className="flex items-center gap-4 rounded-2xl bg-brand-800 p-5 text-white hover:bg-brand-700"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-600">
              <Phone className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-brand-200">24×7 emergency</span>
              <span className="block truncate text-lg font-semibold">{site.emergencyPhone}</span>
            </span>
            <ArrowRight className="size-5 text-brand-300" aria-hidden="true" />
          </a>
        </div>
      </Container>
    </section>
  );
}

function Specialities() {
  const departments = useDepartments({ page: 1, limit: 12 });
  const items = departments.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className="bg-white py-14 sm:py-20">
      <Container className="space-y-8">
        <SectionHeading
          eyebrow="Specialities"
          title="Care for every need"
          text="Consult experienced specialists across departments."
          action={
            <Link to="/doctors" className={linkArrow}>
              All doctors
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((d) => (
            <Link
              key={d.id}
              to={`/doctors?departmentId=${d.id}`}
              className="group flex gap-3.5 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-600 group-hover:text-white">
                <Stethoscope className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-slate-900">{d.name}</span>
                {d.description && (
                  <span className="mt-0.5 line-clamp-2 block text-sm text-slate-500">{d.description}</span>
                )}
              </span>
            </Link>
          ))}
        </div>
      </Container>
    </section>
  );
}

function FeaturedDoctors() {
  const doctors = useDoctors({ page: 1, limit: 4 });
  const items = doctors.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className="py-14 sm:py-20">
      <Container className="space-y-8">
        <SectionHeading
          eyebrow="Our doctors"
          title="Meet our specialists"
          action={
            <Link to="/doctors" className={linkArrow}>
              View all doctors
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((d) => (
            <DoctorCard key={d.id} doctor={d} />
          ))}
        </div>
      </Container>
    </section>
  );
}

const SERVICES: Array<{ icon: LucideIcon; title: string; text: string; to: string; cta: string }> = [
  {
    icon: CalendarCheck,
    title: 'Doctor consultations',
    text: 'See live slots and book a time that suits you.',
    to: '/book',
    cta: 'Book a visit',
  },
  {
    icon: FlaskConical,
    title: 'Lab tests',
    text: 'Prices, preparation and report times for every test.',
    to: '/tests',
    cta: 'Browse tests',
  },
  {
    icon: FileText,
    title: 'Online reports',
    text: 'Track your tests and download reports when ready.',
    to: '/lab-orders',
    cta: 'My reports',
  },
  {
    icon: BadgePercent,
    title: 'Membership plans',
    text: 'Save on consultations, tests and more.',
    to: '/membership',
    cta: 'See plans',
  },
];

function Services() {
  return (
    <section className="bg-white py-14 sm:py-20">
      <Container className="space-y-8">
        <SectionHeading eyebrow="Services" title="Everything you need, online" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map(({ icon: Icon, title, text, to, cta }) => (
            <Link
              key={title}
              to={to}
              className="group flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-6 transition-colors hover:border-brand-300 hover:bg-white"
            >
              <span className="flex size-12 items-center justify-center rounded-xl bg-brand-600 text-white">
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-semibold text-slate-900">{title}</h3>
              <p className="mt-1.5 flex-1 text-sm text-slate-600">{text}</p>
              <span className={cn(linkArrow, 'mt-4')}>
                {cta}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          ))}
        </div>
      </Container>
    </section>
  );
}

function Plans() {
  const plans = usePlans({ page: 1, limit: 20, isActive: 'true' });
  if (!plans.data?.items.length) return null;
  return (
    <section className="py-14 sm:py-20">
      <Container className="space-y-8">
        <SectionHeading
          eyebrow="Membership"
          title="Save on every visit"
          text="One plan for discounts on consultations, tests and more at all our branches."
          action={
            <Link to="/membership" className={linkArrow}>
              Compare plans
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <PatientPlanList />
      </Container>
    </section>
  );
}

const REASONS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: CalendarClock,
    title: 'Live appointment slots',
    text: 'See real availability and book in a minute.',
  },
  { icon: FileText, title: 'Reports online', text: 'Download lab reports as soon as they are ready.' },
  { icon: CreditCard, title: 'Clear pricing', text: 'Fees and test prices are shown before you book.' },
  { icon: Lock, title: 'Private and secure', text: 'Your health records are visible only to you.' },
];

function WhyUs() {
  return (
    <section className="bg-white py-14 sm:py-20">
      <Container className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-center">
        <SectionHeading
          eyebrow="Why choose us"
          title="Care that respects your time"
          text={`From booking to reports, ${site.name} keeps your care simple and transparent.`}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {REASONS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4 rounded-xl border border-slate-200 p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-semibold text-slate-900">{title}</span>
                <span className="mt-1 block text-sm text-slate-600">{text}</span>
              </span>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

function CallToAction() {
  return (
    <section className="py-14 sm:py-20">
      <Container>
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 px-6 py-10 text-white sm:px-12 sm:py-14">
          <Stethoscope
            className="absolute -right-10 -bottom-12 size-72 text-white/10"
            strokeWidth={1}
            aria-hidden="true"
          />
          <div className="relative max-w-xl">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Need to see a doctor?</h2>
            <p className="mt-2 text-brand-100">
              Pick a specialist and a time that suits you. It takes about a minute.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/book"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
              >
                <CalendarCheck className="size-4" aria-hidden="true" />
                Book appointment
              </Link>
              <Link
                to="/contact"
                className="inline-flex h-11 items-center gap-2 rounded-lg px-5 text-sm font-semibold text-white ring-1 ring-white/40 hover:bg-white/10"
              >
                <Phone className="size-4" aria-hidden="true" />
                Contact us
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

/** The public home page of the hospital website. */
export function HomePage() {
  return (
    <>
      <WelcomeStrip />
      <Hero />
      <Specialities />
      <FeaturedDoctors />
      <Services />
      <Plans />
      <WhyUs />
      <CallToAction />
    </>
  );
}
