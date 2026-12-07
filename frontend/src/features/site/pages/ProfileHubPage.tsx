import {
  BadgePercent,
  CalendarDays,
  ChevronRight,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Pencil,
  MessageCircleQuestion,
  Phone,
  Receipt,
  ShieldCheck,
  Stethoscope,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate } from 'react-router';

import { InstallAppRow } from '@/components/pwa/InstallApp';
import { Avatar, Spinner } from '@/components/ui';
import { useAuth, useLogout } from '@/features/auth';
import { useContacts, useSiteName } from '@/features/settings';
import { ContactSupportRows } from '@/features/support';
import { useIsDesktop } from '@/hooks/use-media-query';
import { mediaUrl } from '@/lib/media';

interface Row {
  to: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  tone: string;
}

const ACCOUNT_ROWS: Row[] = [
  {
    to: '/my-account',
    label: 'My health',
    hint: 'Visits, reports and membership at a glance',
    icon: LayoutDashboard,
    tone: 'bg-brand-50 text-brand-700',
  },
  { to: '/my-appointments', label: 'My appointments', icon: CalendarDays, tone: 'bg-sky-50 text-sky-700' },
  { to: '/my-reports', label: 'My reports', icon: FileText, tone: 'bg-indigo-50 text-indigo-700' },
  { to: '/order-tests', label: 'Order lab tests', icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  { to: '/my-bills', label: 'Bills & payments', icon: Receipt, tone: 'bg-amber-50 text-amber-700' },
  {
    to: '/my-family',
    label: 'Family members',
    hint: 'Book visits and tests for your family',
    icon: Users,
    tone: 'bg-violet-50 text-violet-700',
  },
  {
    to: '/my-membership',
    label: 'My membership',
    icon: BadgePercent,
    tone: 'bg-emerald-50 text-emerald-700',
  },
];

const EXPLORE_ROWS: Row[] = [
  { to: '/doctors', label: 'Find a doctor', icon: Stethoscope, tone: 'bg-sky-50 text-sky-700' },
  { to: '/tests', label: 'Lab tests & prices', icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  { to: '/membership', label: 'Membership plans', icon: BadgePercent, tone: 'bg-amber-50 text-amber-700' },
  { to: '/contact', label: 'Contact & branches', icon: Phone, tone: 'bg-brand-50 text-brand-700' },
];

const HELP_ROWS: Row[] = [
  {
    to: '/faqs',
    label: 'Help & FAQs',
    hint: 'Answers to common questions',
    icon: MessageCircleQuestion,
    tone: 'bg-rose-50 text-rose-700',
  },
  { to: '/privacy', label: 'Privacy policy', icon: ShieldCheck, tone: 'bg-slate-100 text-slate-600' },
  { to: '/terms', label: 'Terms of use', icon: FileText, tone: 'bg-slate-100 text-slate-600' },
];

/** A titled card of rows; `extra` adds rows of other kinds (e.g. buttons) before the links. */
function Group({ title, rows, extra }: { title: string; rows: Row[]; extra?: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-slate-400 uppercase">{title}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
        {extra}
        {rows.map(({ to, label, hint, icon: Icon, tone }) => (
          <li key={to}>
            <Link to={to} className="flex min-h-14 items-center gap-3.5 px-3.5 py-2.5 active:bg-slate-50">
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium text-slate-900">{label}</span>
                {hint && <span className="block truncate text-xs text-slate-500">{hint}</span>}
              </span>
              <ChevronRight className="size-5 shrink-0 text-slate-300" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The mobile app's "Profile" tab: who's signed in (or sign in / register), every account page,
 * the rest of the hospital's pages, install, emergency and sign out. On desktop the header menus
 * do this job, so the address opens the closest desktop page instead.
 */
export function ProfileHubPage() {
  const isDesktop = useIsDesktop();
  const siteName = useSiteName();
  const { user } = useAuth();
  const logout = useLogout();
  const { emergencyPhone } = useContacts();
  const isPatient = user?.role === 'patient';

  if (isDesktop) {
    return <Navigate to={isPatient ? '/my-profile' : user ? '/admin' : '/login'} replace />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pt-4 pb-6">
      <h1 className="text-[26px] leading-tight font-bold tracking-tight text-slate-900">Profile</h1>

      {user ? (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-5 text-white shadow-lg shadow-brand-800/20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-10 size-40 rounded-full bg-white/10"
          />
          <div className="relative flex items-center gap-4">
            <Avatar
              name={user.name}
              src={mediaUrl(user.photoUrl)}
              size="xl"
              className="shrink-0 bg-white text-brand-700 ring-4 ring-white/25"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold">{user.name}</p>
              <p className="truncate text-sm text-brand-100">{user.email}</p>
              {!isPatient && (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-xs font-semibold">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  Admin
                </span>
              )}
            </div>
          </div>
          <Link
            to={isPatient ? '/my-profile' : '/admin'}
            className="relative mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-brand-700 active:scale-[0.98]"
          >
            {isPatient ? (
              <>
                <Pencil className="size-4" aria-hidden="true" />
                Edit profile
              </>
            ) : (
              <>
                <ShieldCheck className="size-4" aria-hidden="true" />
                Open admin console
              </>
            )}
          </Link>
        </div>
      ) : (
        <div className="rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-lg shadow-brand-800/20">
          <p className="text-lg font-semibold">Your health, in one place</p>
          <p className="mt-0.5 text-sm text-brand-100">Sign in to book visits, see reports and pay bills.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link
              to="/login"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-white text-sm font-semibold text-brand-700 active:scale-[0.98]"
            >
              <LogIn className="size-4" aria-hidden="true" />
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-white/15 text-sm font-semibold text-white ring-1 ring-white/25 active:scale-[0.98]"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              Register
            </Link>
          </div>
        </div>
      )}

      {isPatient && <Group title="My account" rows={ACCOUNT_ROWS} />}
      <Group title="Explore" rows={EXPLORE_ROWS} />
      <Group title="Help & support" rows={HELP_ROWS} extra={<ContactSupportRows />} />

      <InstallAppRow />

      <a
        href={`tel:${emergencyPhone}`}
        className="flex min-h-14 items-center gap-3 rounded-2xl border border-red-100 bg-red-50 p-3 text-red-800 active:bg-red-100"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
          <Phone className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-xs font-medium text-red-700">Emergency · 24×7</span>
          <span className="block truncate font-semibold">{emergencyPhone}</span>
        </span>
      </a>

      {user && (
        <button
          type="button"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-semibold text-red-600 shadow-sm ring-1 ring-slate-200/70 active:bg-red-50 disabled:opacity-60"
        >
          {logout.isPending ? (
            <Spinner className="size-4" />
          ) : (
            <LogOut className="size-4" aria-hidden="true" />
          )}
          Sign out
        </button>
      )}

      <p className="text-center text-xs text-slate-400">
        © {new Date().getFullYear()} {siteName}
      </p>
    </div>
  );
}
