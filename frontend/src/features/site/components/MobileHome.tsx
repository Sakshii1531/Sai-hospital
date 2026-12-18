import {
  BadgePercent,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronRight,
  FileText,
  FlaskConical,
  MapPin,
  Phone,
  Receipt,
  Search,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { InstallAppCard } from '@/components/pwa/InstallApp';
import { Avatar } from '@/components/ui';
import { NoticeStrip, OffersSection } from '@/features/announcements';
import { LiveQueueLine, useMyAppointments } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { BannerCarousel } from '@/features/banners';
import { BlogCard, usePublishedBlogs } from '@/features/blogs';
import { BranchPill, useSelectedBranch } from '@/features/branches';
import { useDepartments } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { describeBenefits, formatValidity, usePlans } from '@/features/memberships';
import { useContacts, useSiteName } from '@/features/settings';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor, MembershipPlan } from '@/types/api';

const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const bookDoctorPath = (d: Doctor) =>
  `/book-appointment?${new URLSearchParams({ branchId: d.branch.id, departmentId: d.department.id, doctorId: d.id })}`;

interface Action {
  to: string;
  label: string;
  icon: LucideIcon;
  tone: string;
}

const GUEST_ACTIONS: Action[] = [
  { to: '/book-appointment', label: 'Book visit', icon: CalendarPlus, tone: 'bg-brand-50 text-brand-700' },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope, tone: 'bg-sky-50 text-sky-700' },
  { to: '/tests', label: 'Lab tests', icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  { to: '/membership', label: 'Membership', icon: BadgePercent, tone: 'bg-amber-50 text-amber-700' },
];
const PATIENT_ACTIONS: Action[] = [
  { to: '/book-appointment', label: 'Book visit', icon: CalendarPlus, tone: 'bg-brand-50 text-brand-700' },
  { to: '/my-reports', label: 'Reports', icon: FileText, tone: 'bg-sky-50 text-sky-700' },
  { to: '/order-tests', label: 'Book lab tests', icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  { to: '/my-bills', label: 'Bills', icon: Receipt, tone: 'bg-amber-50 text-amber-700' },
];

function Block({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-4">
        <h2 className="text-[17px] font-semibold tracking-tight text-slate-900">{title}</h2>
        {to && (
          <Link
            to={to}
            className="-mr-2 inline-flex min-h-10 items-center gap-0.5 rounded-full px-2 text-sm font-medium text-brand-700 active:bg-brand-50"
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

/** A horizontally swiped row of cards that snap into place, bleeding to the screen edge. */
function Carousel({ children }: { children: ReactNode }) {
  return (
    <ul className="flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {children}
    </ul>
  );
}

/** How many benefit lines a plan card on the home screen lists before "+N more". */
const PLAN_BENEFITS_SHOWN = 2;

/** One membership plan in the home-screen row: a compact card in the brand teal. */
function PlanSlide({ plan }: { plan: MembershipPlan }) {
  const benefits = describeBenefits(plan.benefits);
  const more = benefits.length - PLAN_BENEFITS_SHOWN;
  return (
    <Link
      to="/membership"
      className="flex h-full flex-col rounded-2xl bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-3.5 text-white shadow-md shadow-brand-800/20 transition-transform active:scale-[0.98]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-semibold">{plan.name}</p>
        <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
          {formatValidity(plan.validityDays)}
        </span>
      </div>
      <p className="tabular mt-0.5 text-xl font-bold tracking-tight">{formatCurrency(plan.price)}</p>
      <ul className="mt-2.5 flex-1 space-y-1 border-t border-white/15 pt-2.5 text-xs">
        {benefits.slice(0, PLAN_BENEFITS_SHOWN).map((b) => (
          <li key={b.key} className="flex gap-1.5">
            <Check className="mt-0.5 size-3 shrink-0 text-brand-100" aria-hidden="true" />
            <span className="line-clamp-1 text-brand-50">{b.text}</span>
          </li>
        ))}
        {more > 0 && (
          <li className="pl-4.5 text-[11px] font-medium text-brand-100">
            +{more} more {more === 1 ? 'benefit' : 'benefits'}
          </li>
        )}
      </ul>
      <span className="mt-3 inline-flex h-8 items-center justify-center gap-0.5 rounded-lg bg-white text-xs font-semibold text-brand-700">
        View plan
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </span>
    </Link>
  );
}

/** A signed-in patient's next booked visit, front and centre. */
function NextVisit() {
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  const upcoming = useMyAppointments({ page: 1, limit: 3, scope: 'upcoming' }, { enabled: isPatient });
  if (!isPatient) return null;
  const next = upcoming.data?.items.find((a) => a.status === 'booked' || a.status === 'checked_in');
  if (!next) return null;
  return (
    <div className="mx-4 space-y-2">
      <Link
        to="/my-appointments"
        className="flex items-center gap-3.5 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/70 transition-transform active:scale-[0.98]"
      >
        <span className="flex size-13 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-600 text-white">
          <span className="text-[10px] font-semibold uppercase">
            {formatDate(next.date, { month: 'short' })}
          </span>
          <span className="text-lg leading-none font-bold">{formatDate(next.date, { day: 'numeric' })}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-brand-700">Your next visit</span>
          <span className="block truncate font-semibold text-slate-900">{next.doctor.name}</span>
          <span className="flex items-center gap-1 text-sm text-slate-500">
            <CalendarClock className="size-3.5" aria-hidden="true" />
            {formatTimeOfDay(next.time)} · Token {next.token}
          </span>
        </span>
        <ChevronRight className="size-5 text-slate-400" aria-hidden="true" />
      </Link>
      <LiveQueueLine appointment={next} />
    </div>
  );
}

/**
 * Home on phones and tablets: an app home screen rather than a shrunken web page. Branch, greeting
 * and search on a brand header, the next visit, shortcuts, swipeable specialities and doctors,
 * membership and emergency. Same data as the desktop home page. (FAQs live in Profile › Help.)
 */
export function MobileHome() {
  const siteName = useSiteName();
  const { emergencyPhone } = useContacts();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const departments = useDepartments({ page: 1, limit: 8, isActive: 'true' });
  const selection = useSelectedBranch();
  const doctors = useDoctors(
    { page: 1, limit: 8, isActive: 'true', branchId: selection.branchId || undefined },
    { enabled: selection.ready },
  );
  const plans = usePlans({ page: 1, limit: 10, isActive: 'true' });
  const blogs = usePublishedBlogs({ page: 1, limit: 5 });
  const actions = user?.role === 'patient' ? PATIENT_ACTIONS : GUEST_ACTIONS;

  return (
    <div className="space-y-7 pb-4">
      {/* Brand header (full width): greeting and search. */}
      <div className="relative">
        <div className="relative overflow-hidden rounded-b-[2rem] bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-16 text-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -top-16 -right-12 size-48 rounded-full bg-white/10" />
            <div className="absolute top-10 -right-20 size-44 rounded-full border border-white/15" />
          </div>
          <div className="relative mx-auto max-w-2xl px-5">
            <div className="mb-4 empty:hidden">
              <BranchPill selection={selection} />
            </div>
            <p className="text-sm text-brand-100">{greeting()}</p>
            <h1 className="text-[26px] leading-tight font-bold tracking-tight">
              {user ? `Hello, ${user.name.split(' ')[0]}` : `Welcome to ${siteName}`}
            </h1>
            <p className="mt-1 text-sm text-brand-100">How can we help you today?</p>
          </div>
        </div>
        <form
          role="search"
          className="relative mx-auto -mt-7 max-w-2xl px-4"
          onSubmit={(e) => {
            e.preventDefault();
            const q = search.trim();
            navigate(q ? `/doctors?search=${encodeURIComponent(q)}` : '/doctors');
          }}
        >
          <label className="flex h-14 items-center gap-3 rounded-2xl bg-white px-4 shadow-lg ring-1 shadow-slate-900/10 ring-slate-200/70 focus-within:ring-2 focus-within:ring-brand-500">
            <Search className="size-5 text-brand-600" aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              aria-label="Search doctors or specialities"
              placeholder="Search doctors, specialities…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
            />
          </label>
        </form>
      </div>

      <div className="mx-auto w-full max-w-2xl empty:hidden">
        {/* Notices, managed in Admin › Announcements & offers. Hidden when none is live. */}
        <NoticeStrip
          branchId={selection.branchId || undefined}
          className="mx-4 -mt-2 overflow-hidden rounded-xl"
        />
      </div>
      {/* Offers and updates, managed in Admin › Home banners: full width. Hidden when there are none. */}
      <BannerCarousel className="-mt-2" />

      <div className="mx-auto max-w-2xl space-y-7">
        <NextVisit />

        <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2 px-4">
          {actions.map(({ to, label, icon: Icon, tone }) => (
            <Link
              key={to}
              to={to}
              className="flex flex-col items-center gap-2 rounded-2xl px-1 py-2 text-center text-xs font-medium text-slate-700 transition-transform active:scale-95"
            >
              <span className={`flex size-14 items-center justify-center rounded-2xl ${tone}`}>
                <Icon className="size-6" aria-hidden="true" />
              </span>
              {label}
            </Link>
          ))}
        </nav>

        <div className="px-4 empty:hidden">
          <InstallAppCard />
        </div>

        <OffersSection variant="slider" branchId={selection.branchId || undefined} />

        {(departments.data?.items.length ?? 0) > 0 && (
          <Block title="Specialities" to="/doctors">
            <Carousel>
              {departments.data!.items.map((d) => (
                <li key={d.id} className="snap-start">
                  <Link
                    to={`/doctors?departmentId=${d.id}`}
                    className="flex h-full w-28 flex-col items-center gap-2.5 rounded-2xl bg-white p-3.5 text-center shadow-sm ring-1 ring-slate-200/70 transition-transform active:scale-95"
                  >
                    <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                      <Stethoscope className="size-6" aria-hidden="true" />
                    </span>
                    <span className="line-clamp-2 text-xs leading-snug font-medium text-slate-800">
                      {d.name}
                    </span>
                  </Link>
                </li>
              ))}
            </Carousel>
          </Block>
        )}

        {(doctors.data?.items.length ?? 0) > 0 && (
          <Block title="Top doctors" to="/doctors">
            <Carousel>
              {doctors.data!.items.map((d) => (
                <li key={d.id} className="snap-start">
                  <div className="flex h-full w-60 flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
                    <div className="flex items-center gap-3">
                      <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" className="bg-brand-50" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{d.name}</p>
                        <p className="truncate text-sm text-brand-700">{d.department.name}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5">
                        {d.experienceYears} yrs exp.
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5">
                        {formatCurrency(d.consultationFee)}
                      </span>
                    </div>
                    <Link
                      to={bookDoctorPath(d)}
                      className="mt-3.5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-600 text-sm font-semibold text-white transition-transform active:scale-[0.97]"
                    >
                      <CalendarPlus className="size-4" aria-hidden="true" />
                      Book visit
                    </Link>
                  </div>
                </li>
              ))}
            </Carousel>
          </Block>
        )}

        {plans.data && plans.data.items.length > 0 && (
          <Block title="Membership plans" to="/membership">
            <Carousel>
              {plans.data.items.map((plan) => (
                <li key={plan.id} className="w-[58%] max-w-[15rem] shrink-0 snap-start">
                  <PlanSlide plan={plan} />
                </li>
              ))}
            </Carousel>
          </Block>
        )}

        {blogs.data && blogs.data.items.length > 0 && (
          <Block title="Health insights" to="/blogs">
            <Carousel>
              {blogs.data.items.map((b) => (
                <li key={b.id} className="flex w-[78%] max-w-[18rem] shrink-0 snap-start">
                  <BlogCard blog={b} className="w-full" />
                </li>
              ))}
            </Carousel>
          </Block>
        )}

        <div className="grid grid-cols-2 gap-2.5 px-4">
          <a
            href={`tel:${emergencyPhone}`}
            className="flex items-center gap-2.5 rounded-xl bg-gradient-to-br from-red-500 to-red-700 px-3 py-2.5 text-white shadow-sm shadow-red-600/20 transition-transform active:scale-[0.97]"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20">
              <Phone className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold">Emergency</span>
              <span className="block truncate text-[11px] text-red-100">Call {emergencyPhone} · 24×7</span>
            </span>
          </a>
          <Link
            to="/contact"
            className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-200/70 transition-transform active:scale-[0.97]"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <MapPin className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold text-slate-900">Find us</span>
              <span className="block truncate text-[11px] text-slate-500">Directions & map</span>
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
