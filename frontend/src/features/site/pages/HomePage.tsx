import {
  ArrowRight,
  BadgePercent,
  Building2,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  Crown,
  FileText,
  FlaskConical,
  Lock,
  Phone,
  Quote,
  Search,
  Star,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import floatingPillsImg from '@/assets/hero/floating-pills.png';
import pillsJarImg from '@/assets/hero/pills-jar.png';
import stethoscopeHeartImg from '@/assets/hero/stethoscope-heart.png';
import vitaminCPillsImg from '@/assets/hero/vitamin-c-pills.png';
import { buttonStyles } from '@/components/ui';
import { useMyAppointments } from '@/features/appointments';
import { NoticeStrip, OffersSection } from '@/features/announcements';
import { useAuth } from '@/features/auth';
import { BannerStrip } from '@/features/banners';
import { LatestBlogs } from '@/features/blogs';
import { useBranchSelection, useBranches, useSelectedBranch } from '@/features/branches';
import { useDepartments } from '@/features/departments';
import { useDiagnosticTests } from '@/features/diagnostics';
import { useDoctors } from '@/features/doctors';
import { FaqSection } from '@/features/faqs';
import { describeBenefits, formatValidity, usePlans } from '@/features/memberships';
import { usePublicReviews } from '@/features/reviews';
import { useContacts, useSiteName, useSiteSettings } from '@/features/settings';
import { useIsInstalledApp } from '@/hooks/use-installed-app';
import { useIsDesktop } from '@/hooks/use-media-query';
import { Container } from '@/layouts/SiteLayout';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay, initials } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { MembershipPlan, Review } from '@/types/api';

import { DoctorCard } from '../components/DoctorCard';
import { MobileHome } from '../components/MobileHome';
import { TestCard } from '../components/TestCard';

const linkArrow = 'inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800';

/**
 * Signed-in patients browsing the website: a greeting and their next visit (with a link to it),
 * right under the header. Hidden inside the installed app, where the account is already one
 * tap away and a "go to your account" banner would only repeat it.
 */
function WelcomeStrip() {
  const { user } = useAuth();
  const isInstalledApp = useIsInstalledApp();
  const show = user?.role === 'patient' && !isInstalledApp;
  const upcoming = useMyAppointments({ page: 1, limit: 1, scope: 'upcoming' }, { enabled: show });
  if (!show) return null;
  const next = upcoming.data?.items.find((a) => a.status === 'booked' || a.status === 'checked_in');
  const firstName = user.name.split(' ')[0];
  return (
    <div className="border-b border-brand-100 bg-brand-50">
      <Container className="flex items-center gap-3 py-2 text-[13px] sm:py-3 sm:text-sm">
        <CalendarClock className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-slate-700">
          {next ? (
            <>
              <span className="hidden sm:inline">Welcome back, {firstName}. </span>
              Next visit:{' '}
              <span className="font-semibold text-slate-900">
                {formatDate(next.date, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
                {formatTimeOfDay(next.time)}
                <span className="hidden sm:inline"> with {next.doctor.name}</span>
              </span>
            </>
          ) : (
            <>Hi {firstName}, no upcoming visits.</>
          )}
        </p>
        {/* Only a link to the visit itself: "My account" is already in the header. */}
        {next && (
          <Link to="/my-appointments" className={cn(linkArrow, 'shrink-0 text-[13px] sm:text-sm')}>
            View visit
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        )}
      </Container>
    </div>
  );
}

function Hero() {
  const navigate = useNavigate();
  const departments = useDepartments({ page: 1, limit: 100 });
  const doctors = useDoctors({ page: 1, limit: 1 });
  const branches = useBranches({ page: 1, limit: 1 });
  const settings = useSiteSettings();
  const [departmentId, setDepartmentId] = useState('');

  const heroImage = mediaUrl(settings.data?.heroImageUrl);
  const { emergencyPhone } = useContacts();
  const siteName = useSiteName();
  const heroTitle = settings.data?.heroTitle;
  const heroText = settings.data?.heroText;
  const stats: Array<{ icon: LucideIcon; value?: number; label: string }> = [
    { icon: Stethoscope, value: departments.data?.meta.total, label: 'Specialities' },
    { icon: Users, value: doctors.data?.meta.total, label: 'Doctors' },
    { icon: Building2, value: branches.data?.meta.total, label: 'Branches' },
  ];

  return (
    // Raised, so the section below doesn't cut off the banner's shadow.
    <section className="relative z-[1] bg-white pt-3 pb-2 sm:pt-5 sm:pb-4">
      <Container>
        {/* Doctor search, centered pill bar below the navbar. */}
        <form
          className="mx-auto mb-3 flex max-w-3xl items-center gap-2 rounded-full border border-slate-200 bg-white p-1 pl-4 shadow-sm shadow-slate-900/5 sm:mb-4 sm:pl-5"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(departmentId ? `/doctors?departmentId=${departmentId}` : '/doctors');
          }}
        >
          <label htmlFor="hero-speciality" className="sr-only">
            Find the right doctor
          </label>
          <select
            id="hero-speciality"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="h-8 min-w-0 flex-1 bg-transparent pr-2 text-sm text-slate-700 focus:outline-none"
          >
            <option value="">Find the right doctor — All specialities</option>
            {(departments.data?.items ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            aria-label="Show doctors"
            title="Show doctors"
            className={cn(buttonStyles({ size: 'md' }), 'size-8 shrink-0 rounded-full p-0 lg:size-8')}
          >
            <Search className="size-3.5" aria-hidden="true" />
          </button>
        </form>

        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-800 text-white shadow-lg shadow-brand-800/20 sm:rounded-3xl sm:shadow-xl">
          {/* Soft light behind the doctor and faint line icons, as on a printed banner. */}
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_68%_45%,rgb(255_255_255/0.18),transparent_45%)]"
            aria-hidden="true"
          />
          <Stethoscope
            className="pointer-events-none absolute top-10 left-[46%] size-16 rotate-12 text-white/10"
            strokeWidth={1.25}
            aria-hidden="true"
          />
          <FlaskConical
            className="pointer-events-none absolute bottom-24 left-[40%] size-12 -rotate-12 text-white/10"
            strokeWidth={1.25}
            aria-hidden="true"
          />

          <div className="relative grid lg:min-h-[340px] lg:grid-cols-[1.15fr_1fr] xl:grid-cols-[1.2fr_1fr_auto]">
            <div className="px-5 pt-5 pb-5 sm:px-10 sm:pt-7 sm:pb-20 lg:pt-9 lg:pb-20">
              {/* Heading and text can be changed in Admin › Settings; this is the built-in wording. */}
              <h1 className="text-[1.65rem] leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.05] sm:font-bold xl:text-6xl">
                {heroTitle ?? (
                  <>
                    Your health,
                    <br />
                    in <span className="text-brand-200">expert hands</span>
                  </>
                )}
              </h1>
              <p className="mt-2 max-w-lg text-sm text-brand-100 sm:mt-3 sm:text-lg">
                {heroText ??
                  'Book a consultation with our specialists, order lab tests and get your reports online, all in one place.'}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:flex sm:flex-wrap sm:gap-3">
                <Link
                  to="/book-appointment"
                  className={cn(
                    buttonStyles({ size: 'lg' }),
                    'h-10 bg-white px-3 text-brand-800 hover:bg-brand-50 focus-visible:outline-white sm:h-11 sm:px-4',
                  )}
                >
                  <CalendarCheck className="size-4" aria-hidden="true" />
                  Book appointment
                </Link>
                <Link
                  to="/doctors"
                  className={cn(
                    buttonStyles({ size: 'lg', variant: 'ghost' }),
                    'h-10 px-3 text-white ring-1 ring-white/40 hover:bg-white/10 focus-visible:outline-white sm:h-11 sm:px-4',
                  )}
                >
                  <Search className="size-4" aria-hidden="true" />
                  Find a doctor
                </Link>
              </div>
              <ul className="mt-4 space-y-2 text-xs text-brand-50 sm:mt-5 sm:text-sm">
                <li>
                  <a
                    href={`tel:${emergencyPhone}`}
                    className="inline-flex items-center gap-2.5 hover:text-white"
                  >
                    <span className="flex size-6 items-center justify-center rounded-full bg-red-600 sm:size-7">
                      <Phone className="size-3.5" aria-hidden="true" />
                    </span>
                    <span>
                      24×7 emergency: <span className="font-semibold text-white">{emergencyPhone}</span>
                    </span>
                  </a>
                </li>
                <li className="inline-flex items-center gap-2.5">
                  <span className="flex size-6 items-center justify-center rounded-full bg-white/15 sm:size-7">
                    <FileText className="size-3.5" aria-hidden="true" />
                  </span>
                  Lab reports and bills online, anytime
                </li>
              </ul>
            </div>

            {/* The doctor stands inside the circle on the banner's bottom edge. */}
            <div className="relative hidden lg:block">
              <div
                className="pointer-events-none absolute bottom-[-12%] left-1/2 aspect-square h-[88%] -translate-x-1/2"
                aria-hidden="true"
              >
                <div className="h-full w-full animate-[orbit-spin_24s_linear_infinite] motion-reduce:animate-none">
                  {[
                    { src: pillsJarImg, pos: 'top-[3%] left-[23%]' },
                    { src: stethoscopeHeartImg, pos: 'top-[3%] left-[77%]' },
                    { src: floatingPillsImg, pos: 'top-1/2 left-[104%]' },
                    { src: pillsJarImg, pos: 'top-[97%] left-[77%]' },
                    { src: stethoscopeHeartImg, pos: 'top-[97%] left-[23%]' },
                    { src: floatingPillsImg, pos: 'top-1/2 left-[-4%]' },
                  ].map(({ src, pos }) => (
                    <div
                      key={pos}
                      className={cn('absolute size-16 -translate-x-1/2 -translate-y-1/2 xl:size-20', pos)}
                    >
                      <img
                        src={src}
                        alt=""
                        className="h-full w-full animate-[orbit-counter_24s_linear_infinite] object-contain drop-shadow-lg motion-reduce:animate-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="absolute bottom-[-12%] left-1/2 aspect-square h-[88%] -translate-x-1/2 overflow-hidden rounded-full bg-white/10 ring-1 ring-white/15">
                {heroImage ? (
                  <img
                    src={heroImage}
                    alt={`A doctor at ${siteName}`}
                    className="h-full w-full -translate-y-4 scale-105 object-cover object-top drop-shadow-2xl"
                  />
                ) : (
                  <Stethoscope
                    className="absolute bottom-[30%] left-1/2 size-40 -translate-x-1/2 text-white/25"
                    strokeWidth={1}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>

            <dl className="relative hidden flex-col justify-center gap-5 py-8 pr-10 pl-2 text-right xl:flex">
              {stats.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs font-semibold tracking-[0.18em] text-brand-100 uppercase">
                    {label}
                  </dt>
                  <dd className="text-4xl font-bold text-brand-200">{value ?? '–'}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Stats for screens where the banner has no room for them. */}
        <dl className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white py-2.5 sm:mx-10 sm:mt-6 sm:max-w-md sm:gap-4 sm:divide-x-0 sm:border-0 sm:bg-transparent sm:py-0 xl:hidden">
          {stats.map(({ icon: Icon, value, label }) => (
            <div key={label}>
              <dt className="flex items-center justify-center gap-1 text-[11px] text-slate-500 sm:justify-start sm:gap-1.5 sm:text-sm">
                <Icon className="size-3.5 text-brand-600 sm:size-4" aria-hidden="true" />
                {label}
              </dt>
              <dd className="mt-0.5 text-center text-lg font-semibold text-slate-900 sm:mt-1 sm:text-left sm:text-2xl">
                {value ?? '–'}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  );
}

/** Sticky-note colours for the specialities pinboard, cycled per card. */
const noteTones = [
  {
    panel: 'border-orange-200 bg-orange-50',
    number: 'text-orange-600',
    pin: 'bg-[radial-gradient(circle_at_35%_30%,#fdba74,#ea580c_55%,#9a3412)]',
  },
  {
    panel: 'border-blue-200 bg-blue-50',
    number: 'text-blue-600',
    pin: 'bg-[radial-gradient(circle_at_35%_30%,#93c5fd,#2563eb_55%,#1e3a8a)]',
  },
  {
    panel: 'border-violet-200 bg-violet-50',
    number: 'text-violet-600',
    pin: 'bg-[radial-gradient(circle_at_35%_30%,#c4b5fd,#7c3aed_55%,#4c1d95)]',
  },
  {
    panel: 'border-emerald-200 bg-emerald-50',
    number: 'text-emerald-600',
    pin: 'bg-[radial-gradient(circle_at_35%_30%,#6ee7b7,#059669_55%,#064e3b)]',
  },
  {
    panel: 'border-rose-200 bg-rose-50',
    number: 'text-rose-600',
    pin: 'bg-[radial-gradient(circle_at_35%_30%,#fda4af,#e11d48_55%,#881337)]',
  },
];
const noteTilts = ['-rotate-3', 'rotate-3', '-rotate-2', 'rotate-[3.5deg]', 'rotate-2'];

function Specialities() {
  const departments = useDepartments({ page: 1, limit: 12 });
  const items = departments.data?.items ?? [];
  const listRef = useRef<HTMLUListElement>(null);
  const [straight, setStraight] = useState(false);

  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let timer: number | undefined;
    let wasVisible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting && !wasVisible) {
          wasVisible = true;
          setStraight(true);
          window.clearTimeout(timer);
          timer = window.setTimeout(() => setStraight(false), 900);
        } else if (!entry.isIntersecting) {
          wasVisible = false;
          window.clearTimeout(timer);
          setStraight(false);
        }
      },
      { threshold: 0.45 },
    );
    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [items.length]);

  if (items.length === 0) return null;
  return (
    <section className="bg-white pt-8 pb-2 sm:pt-20 sm:pb-4">
      <Container className="space-y-5 sm:space-y-8">
        <div className="relative flex flex-col items-center gap-3 text-center">
          <div className="max-w-2xl">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Care for every need
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-lg">
              Consult experienced doctors across specialities.
            </p>
          </div>
          <Link to="/doctors" className={cn(linkArrow, 'md:absolute md:right-0 md:bottom-1')}>
            All doctors
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        {/* Tilted sticky notes joined by dashed threads. */}
        <div className="relative overflow-hidden rounded-3xl bg-white px-1 pt-5 pb-2 sm:px-10 sm:pt-12 sm:pb-6">
          <ul
            ref={listRef}
            className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-14 sm:gap-y-14 lg:grid-cols-4"
          >
            {items.map((d, i) => {
              const tone = noteTones[i % noteTones.length]!;
              const tilt = noteTilts[i % noteTilts.length]!;
              const endOfRow = i % 4 === 3 || i === items.length - 1;
              return (
                <li
                  key={d.id}
                  className={cn('relative', i % 2 === 1 && 'lg:mt-16', i >= 6 && 'max-sm:hidden')}
                >
                  {/* Dashed thread to the next note in the row (desktop only). */}
                  {!endOfRow && (
                    <svg
                      className={cn(
                        'pointer-events-none absolute top-1/2 left-full hidden h-24 w-14 text-slate-400 lg:block',
                        i % 2 === 1 ? '-translate-y-full' : '',
                      )}
                      viewBox="0 0 56 96"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d={i % 2 === 0 ? 'M0 8 C 28 8, 24 88, 56 88' : 'M0 88 C 28 88, 24 8, 56 8'}
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                      />
                    </svg>
                  )}
                  <Link
                    to={`/doctors?departmentId=${d.id}`}
                    className={cn(
                      'group relative block rounded-xl bg-white p-1.5 shadow-lg sm:rounded-2xl sm:p-3 sm:shadow-xl shadow-slate-900/10 ring-1 ring-slate-200/70 transition duration-700 ease-out hover:-translate-y-1 hover:rotate-0 hover:shadow-2xl motion-reduce:transition-none',
                      straight ? '-translate-y-2 rotate-0 scale-[1.02]' : tilt,
                    )}
                  >
                    {/* The pin. */}
                    <span
                      className={cn(
                        'absolute -top-2.5 left-1/2 size-5 -translate-x-1/2 sm:-top-4 sm:size-8 rounded-full shadow-md shadow-slate-900/30',
                        tone.pin,
                      )}
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        'flex min-h-24 flex-col rounded-lg border px-3 pt-4 pb-3 sm:min-h-48 sm:rounded-xl sm:px-5 sm:pt-7 sm:pb-6',
                        tone.panel,
                      )}
                    >
                      <span className="block text-sm font-semibold text-slate-900 sm:text-lg">{d.name}</span>
                      {d.description && (
                        <span className="mt-1 line-clamp-2 block text-xs leading-snug text-slate-600 sm:mt-2 sm:line-clamp-4 sm:text-sm sm:leading-relaxed">
                          {d.description}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </Container>
    </section>
  );
}

function FeaturedDoctors() {
  const selection = useSelectedBranch();
  const doctors = useDoctors(
    { page: 1, limit: 3, branchId: selection.branchId || undefined },
    { enabled: selection.ready },
  );
  const items = doctors.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className="py-8 sm:py-20">
      <Container className="space-y-5 sm:space-y-8">
        <div className="relative flex flex-col items-center gap-3 text-center">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Meet our specialists
            </h2>
          </div>
          <Link to="/doctors" className={cn(linkArrow, 'md:absolute md:right-0 md:bottom-1')}>
            View all doctors
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-x-5 gap-y-1 sm:gap-y-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((d) => (
            <DoctorCard key={d.id} doctor={d} />
          ))}
        </div>
      </Container>
    </section>
  );
}

/**
 * Popular tests and packages, with prices and a button that books them: the ones picked in
 * Admin › Diagnostics ("Show on the home page"), or, until any are, the branch's packages.
 */
function FeaturedTests() {
  const selection = useSelectedBranch();
  const base = { page: 1, limit: 6, branchId: selection.branchId || undefined };
  const featured = useDiagnosticTests({ ...base, featured: 'true' }, { enabled: selection.ready });
  const noneFeatured = featured.isSuccess && featured.data.items.length === 0;
  const packages = useDiagnosticTests({ ...base, kind: 'package' }, { enabled: noneFeatured });
  const items = (noneFeatured ? packages.data?.items : featured.data?.items) ?? [];
  if (items.length === 0) return null;
  return (
    <section className="py-8 sm:py-20">
      <Container className="space-y-5 sm:space-y-8">
        <div className="relative flex flex-col items-center gap-3 text-center">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Popular tests &amp; health packages
            </h2>
            <p className="mt-2 text-sm text-slate-500 sm:text-base">
              Book at the lab or have a technician collect your sample at home.
            </p>
          </div>
          <Link to="/tests" className={cn(linkArrow, 'md:absolute md:right-0 md:bottom-1')}>
            View all tests
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((t) => (
            <TestCard key={t.id} test={t} />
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
    to: '/book-appointment',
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
    to: '/my-reports',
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
    <section className="relative overflow-hidden bg-white pt-10 pb-8 sm:pt-28 sm:pb-20">
      {/* Soft wide arc behind the section: an ellipse wider than the page, so the curve
            stays shallow and runs off both edges instead of turning down at the sides. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-6 bottom-0">
        <div className="absolute top-0 left-[-25%] h-[1400px] w-[150%] rounded-[50%] bg-brand-50" />
        <div className="absolute inset-x-0 top-[700px] bottom-0 bg-brand-50" />
      </div>
      <Container className="relative space-y-5 sm:space-y-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Everything you need, online
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-8">
          {SERVICES.map(({ icon: Icon, title, text, to, cta }, i) => (
            <div key={title} className="relative flex">
              <Link
                to={to}
                className="group flex flex-1 flex-col rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-brand-300 hover:bg-white sm:rounded-2xl sm:bg-slate-50 sm:p-6"
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-brand-600 text-white sm:size-12 sm:rounded-xl">
                  <Icon className="size-[18px] sm:size-6" aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900 sm:mt-5 sm:text-base">{title}</h3>
                <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-600 sm:mt-1.5 sm:line-clamp-none sm:text-sm">
                  {text}
                </p>
                <span className={cn(linkArrow, 'mt-2.5 text-xs sm:mt-4 sm:text-sm')}>
                  {cta}
                  <ArrowRight
                    className="size-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
              {i < SERVICES.length - 1 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-full hidden w-8 -translate-y-1/2 items-center lg:flex"
                >
                  <span className="size-1.5 shrink-0 rounded-full bg-brand-600" />
                  <span className="h-0 flex-1 border-t-2 border-dotted border-brand-600" />
                  <span className="size-1.5 shrink-0 rounded-full bg-brand-600" />
                </div>
              )}
            </div>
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
    <section className="bg-brand-50 py-8 sm:py-20">
      <Container className="space-y-5 sm:space-y-8">
        <div className="relative flex flex-col items-center gap-3 text-center">
          <div className="max-w-2xl">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Save on every visit
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-lg">
              One plan for discounts on consultations, tests and more at all our branches.
            </p>
          </div>
          <Link to="/membership" className={cn(linkArrow, 'md:absolute md:right-0 md:bottom-1')}>
            Compare plans
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid gap-3 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
          {plans.data.items.map((plan, i) => (
            <PlanFlipCard key={plan.id} plan={plan} tone={PLAN_TONES[i % PLAN_TONES.length]!} />
          ))}
        </div>
      </Container>
    </section>
  );
}

/** Front-face gradients, cycled per plan, all from the brand palette. */
const PLAN_TONES = [
  'from-brand-500 to-brand-700',
  'from-brand-600 to-brand-800',
  'from-brand-600 to-slate-800',
];

/**
 * A plan card that shows only the plan name on its front and flips over on hover (or
 * keyboard focus) to show the price and every benefit on its back.
 */
function PlanFlipCard({ plan, tone }: { plan: MembershipPlan; tone: string }) {
  const benefits = describeBenefits(plan.benefits);
  return (
    <Link
      to="/membership"
      className="group block h-36 rounded-2xl perspective-[1400px] sm:h-52 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
      aria-label={`${plan.name} plan: ${formatCurrency(plan.price)} for ${formatValidity(plan.validityDays)}`}
    >
      <div className="relative h-full w-full transition-transform duration-700 ease-[cubic-bezier(.3,.7,.3,1)] transform-3d group-hover:rotate-y-180 group-focus-visible:rotate-y-180 motion-reduce:transition-none">
        {/* Front: just the plan name. */}
        <div
          className={cn(
            'absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-center text-white shadow-xl shadow-brand-900/15 backface-hidden',
            tone,
          )}
        >
          <span className="relative flex size-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 sm:size-12 sm:rounded-2xl">
            <Crown className="size-[18px] sm:size-6" aria-hidden="true" />
          </span>
          <p className="relative mt-2 text-[10px] font-semibold tracking-[0.2em] text-brand-100 uppercase sm:mt-3 sm:text-xs">
            Membership
          </p>
          <h3 className="relative mt-0.5 text-xl font-semibold tracking-tight sm:mt-1 sm:text-3xl sm:font-bold">
            {plan.name}
          </h3>
          <p className="relative mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] sm:mt-3 sm:px-3 sm:py-1 sm:text-xs text-brand-50 ring-1 ring-white/20">
            <span className="hidden [@media(hover:hover)]:inline">Hover to see benefits</span>
            <span className="[@media(hover:hover)]:hidden">Tap to view benefits</span>
          </p>
        </div>

        {/* Back: price, validity and every benefit. */}
        <div className="absolute inset-0 flex rotate-y-180 flex-col rounded-2xl border border-brand-200 bg-white p-4 sm:p-6 shadow-xl shadow-brand-900/15 backface-hidden">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
            <span className="text-xs font-medium text-brand-700">{formatValidity(plan.validityDays)}</span>
          </div>
          <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:mt-1 sm:text-3xl">
            {formatCurrency(plan.price)}
          </p>
          <ul className="mt-2 flex-1 space-y-1.5 overflow-y-auto border-t border-slate-100 pt-2 text-xs sm:mt-4 sm:space-y-2.5 sm:pt-4 sm:text-sm">
            {benefits.map((b) => (
              <li key={b.key} className="flex gap-2.5">
                <b.icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span className="text-slate-700">{b.text}</span>
              </li>
            ))}
          </ul>
          <span className={cn(linkArrow, 'mt-4')}>
            View plan
            <ArrowRight className="size-4" aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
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

// Rendered on desktop only (phones and tablets get MobileHome), so the cards are always one row of four.
function WhyUs() {
  const siteName = useSiteName();
  return (
    <section className="bg-white py-8 sm:py-20">
      <Container>
        <div className="space-y-8 rounded-3xl border border-slate-200 bg-brand-50 px-10 py-12">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-4xl font-semibold tracking-tight text-slate-900">Care that respects your time</h2>
            <p className="mt-2 text-lg text-slate-600">
              From booking to reports, {siteName} keeps your care simple and transparent.
            </p>
          </div>
          <div className="grid grid-cols-4 gap-8">
            {REASONS.map(({ icon: Icon, title, text }, i) => (
              <div
                key={title}
                className="relative flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 xl:flex-row xl:gap-4"
              >
                {/* Dotted connector across the gap to the next card, with a solid dot on each card's edge. */}
                {i < REASONS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 left-full z-10 w-8 -translate-y-1/2 border-t-2 border-dotted border-brand-700 before:absolute before:-top-px before:left-0 before:size-2 before:-translate-x-1/2 before:-translate-y-1/2 before:rounded-full before:bg-brand-700 before:content-[''] after:absolute after:-top-px after:right-0 after:size-2 after:translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:bg-brand-700 after:content-['']"
                  />
                )}
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-base font-semibold text-slate-900">{title}</span>
                  <span className="mt-1 block text-sm text-slate-600">{text}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

function CallToAction() {
  const [tilt, setTilt] = useState({ x: 0, y: 0, hover: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLImageElement>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 36, y: px * 36, hover: true });
  };

  return (
    <section className="py-2 sm:py-6">
      <Container>
        <div className="relative rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 px-5 py-5 text-white sm:rounded-3xl sm:px-10 sm:py-5">
          <div className="absolute top-1/2 -right-2 hidden -translate-y-1/2 sm:block md:right-0">
            <img
              src={vitaminCPillsImg}
              alt=""
              aria-hidden="true"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setTilt({ x: 0, y: 0, hover: false })}
              style={{
                transform: `perspective(800px) rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg) scale(${tilt.hover ? 1.05 : 1})`,
              }}
              className="h-72 w-72 object-contain drop-shadow-xl transition-transform duration-150 ease-out will-change-transform motion-reduce:transform-none md:h-[23rem] md:w-[23rem]"
            />
          </div>
          <div className="relative max-w-xl">
            <h2 className="text-xl font-semibold tracking-tight sm:text-4xl">Need to see a doctor?</h2>
            <p className="mt-1 text-sm text-brand-100 sm:mt-2 sm:text-base">
              Pick a specialist and a time that suits you. It takes about a minute.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 sm:mt-4 sm:gap-3">
              <Link
                to="/book-appointment"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm sm:h-11 sm:px-5 font-semibold text-brand-700 hover:bg-brand-50"
              >
                <CalendarCheck className="size-4" aria-hidden="true" />
                Book appointment
              </Link>
              <Link
                to="/contact"
                className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm sm:h-11 sm:px-5 font-semibold text-white ring-1 ring-white/40 hover:bg-white/10"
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

/** Horizontal offset, scale and dimming for a card `|offset|` places from the centre. */
const COVERFLOW = [
  { x: 0, scale: 1, veil: 0 },
  { x: 260, scale: 0.8, veil: 0.35 },
  { x: 470, scale: 0.66, veil: 0.6 },
];

/** Patient reviews added in Admin › Patient reviews. Hidden until there is at least one. */
function Reviews() {
  const reviews = usePublicReviews().data ?? [];
  if (reviews.length === 0) return null;
  return <ReviewsCarousel reviews={reviews} />;
}

function ReviewsCarousel({ reviews }: { reviews: Review[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = reviews.length;

  // Rotate automatically; pauses while a control inside is focused.
  useEffect(() => {
    if (paused || n < 2) return;
    const id = window.setInterval(() => setActive((a) => (a + 1) % n), 2800);
    return () => window.clearInterval(id);
  }, [paused, n]);

  return (
    <section
      className="relative overflow-hidden bg-white pt-6 pb-8 sm:pt-12 sm:pb-20"
      aria-roledescription="carousel"
      aria-label="Patient reviews"
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {/* Soft brand glow behind the centre card. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_55%_at_50%_62%,var(--color-brand-100),transparent_70%)]"
      />
      <Container className="relative">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            What our patients say
          </h2>
        </div>

        <div className="relative mt-5 h-[16rem] sm:mt-8 sm:h-[19rem]">
          {reviews.map((r, i) => {
            let offset = (((i - active) % n) + n) % n;
            if (offset > n / 2) offset -= n;
            const depth = Math.abs(offset);
            const pos = COVERFLOW[Math.min(depth, COVERFLOW.length - 1)]!;
            const hidden = depth >= COVERFLOW.length;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setActive(i)}
                aria-hidden={depth !== 0}
                tabIndex={depth === 0 ? -1 : undefined}
                aria-label={depth === 0 ? undefined : `Show review ${i + 1}`}
                className={cn(
                  'absolute top-1/2 left-1/2 flex h-[14.5rem] w-[15.5rem] flex-col overflow-hidden rounded-2xl bg-white p-4 text-left sm:h-[16.5rem] sm:w-[19rem] sm:rounded-3xl sm:p-5 shadow-2xl ring-1 transition-all duration-700 ease-[cubic-bezier(.22,.8,.3,1)] motion-reduce:transition-none',
                  depth === 0
                    ? 'shadow-brand-900/20 ring-brand-200/35'
                    : 'shadow-slate-900/10 ring-slate-200/35',
                )}
                style={{
                  transform: `translate(-50%, -50%) translateX(${Math.sign(offset) * pos.x}px) scale(${pos.scale})`,
                  zIndex: 10 - depth,
                  opacity: hidden ? 0 : 1,
                  pointerEvents: hidden ? 'none' : undefined,
                }}
              >
                {/* Pale veil that fades the side cards, like the dimmed cards in a cover flow. */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 bg-white transition-opacity duration-700"
                  style={{ opacity: pos.veil }}
                />
                {depth === 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-500 to-brand-700"
                  />
                )}
                <span className="flex items-start justify-between">
                  <span className="flex size-9 items-center justify-center rounded-full bg-brand-50 text-xs sm:size-10 font-semibold text-brand-700 ring-1 ring-brand-100">
                    {initials(r.name)}
                  </span>
                  <span className="flex items-center gap-1 text-2xl font-light text-slate-900 tabular-nums">
                    {r.rating.toFixed(1)}
                    <span className="sr-only"> out of 5</span>
                    <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                  </span>
                </span>
                <Quote className="mt-2 size-5 text-brand-300 sm:mt-3 sm:size-6" aria-hidden="true" />
                <span className="mt-1.5 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600 sm:mt-2 sm:text-[15px]">
                  {r.text}
                </span>
                <span className="mt-2 block text-base font-semibold text-slate-900 sm:text-lg">{r.name}</span>
                <span className="mt-1.5 flex gap-2 text-[11px] font-medium text-brand-700 sm:text-xs">
                  {r.topic && <span className="rounded-md bg-brand-50 px-2 py-1">{r.topic}</span>}
                  <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-600">
                    {formatDate(r.createdAt, { month: 'short', year: 'numeric' })}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Container>
    </section>
  );
}

/**
 * The public home page. Desktop: the full website sections. Phones and tablets: an app home
 * screen (MobileHome) with the same data.
 */
export function HomePage() {
  const isDesktop = useIsDesktop();
  // The branch the visitor picked (or the nearest), for branch-only notices and offers.
  const branchId = useBranchSelection((s) => s.branchId) ?? undefined;
  if (!isDesktop) return <MobileHome />;
  return (
    <>
      {/* Admin › Announcements & offers; hidden while none is live. */}
      <NoticeStrip branchId={branchId} />
      <WelcomeStrip />
      <Hero />
      {/* Admin › Home banners, those switched on for desktop; nothing at all when there are none. */}
      <BannerStrip />
      <OffersSection branchId={branchId} />
      <FeaturedDoctors />
      <CallToAction />
      <Specialities />
      <FeaturedTests />
      <Services />
      <Plans />
      <WhyUs />
      {/* Managed in Admin › Blogs; hidden until an article is published. */}
      <LatestBlogs />
      <Container className="pt-8 pb-8 sm:pt-20 sm:pb-14">
        <FaqSection />
      </Container>
      <Reviews />
    </>
  );
}
