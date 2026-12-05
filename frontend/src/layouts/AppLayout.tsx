import { ChevronRight, Globe, LayoutGrid, LogOut, Phone } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar, BottomSheet, Spinner } from '@/components/ui';
import { site } from '@/config/site';
import { useAuth, useLogout } from '@/features/auth';
import { useContacts } from '@/features/settings';
import { ContactIconButtons } from '@/features/support';
import { cn } from '@/lib/cn';

import { BackButton } from './BackButton';
import { appNav, findCurrentItem, type NavItem } from './navigation';

/** Consecutive items sharing a section become one group. */
function groups(nav: NavItem[]) {
  const out: Array<{ section?: string; items: NavItem[] }> = [];
  for (const item of nav) {
    const last = out.at(-1);
    if (last && last.section === item.section) last.items.push(item);
    else out.push({ section: item.section, items: [item] });
  }
  return out;
}

const TABS = appNav.filter((item) => item.mobileLabel).slice(0, 4);
const MORE = appNav.filter((item) => !TABS.includes(item));

/**
 * The patient app (/app), built for phones first: a compact top bar and a bottom tab bar
 * (four tabs plus a "More" sheet). On desktop the same app gets a sidebar. Kept separate from
 * the public website: no marketing header or footer, full-height, app-style navigation.
 */
export function AppLayout() {
  const { emergencyPhone } = useContacts();
  const { user } = useAuth();
  const logout = useLogout();
  const { pathname } = useLocation();
  const current = findCurrentItem(appNav, pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = current ? MORE.includes(current) : false;
  const isHome = pathname === '/app';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site app-shell min-h-dvh bg-slate-50 text-slate-900 lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 shrink-0 items-center px-5">
          <AppBrand />
        </div>
        <nav aria-label="App" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
          {groups(appNav).map((group) => (
            <div key={group.section}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                {group.section}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/app'}
                      className={({ isActive }) =>
                        cn(
                          'flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                          isActive
                            ? 'bg-brand-600 font-medium text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )
                      }
                    >
                      <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="space-y-2 p-3">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
          >
            <Globe className="size-4" aria-hidden="true" />
            Hospital website
          </Link>
          {user && (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
              <Link to="/app/profile" className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={user.name} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-900">{user.name}</span>
                  <span className="block truncate text-xs text-slate-500">{user.email}</span>
                </span>
              </Link>
              <button
                type="button"
                title="Sign out"
                aria-label="Sign out"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
              >
                {logout.isPending ? (
                  <Spinner className="size-4" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone: app title bar. Desktop: slim header with breadcrumb. */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 lg:h-16 lg:px-8">
            <div className="min-w-0 flex-1">
              {isHome ? (
                <div className="lg:hidden">
                  <AppBrand />
                </div>
              ) : (
                <div className="flex min-w-0 items-center gap-1 lg:hidden">
                  {/* Screens opened from "More" get a back arrow, like a native app. */}
                  {current && !TABS.includes(current) && <BackButton fallback="/app" />}
                  <p className="truncate text-base font-semibold text-slate-900" aria-hidden="true">
                    {current?.label ?? site.name}
                  </p>
                </div>
              )}
              <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-sm lg:flex">
                <Link to="/app" className="text-slate-500 hover:text-slate-900">
                  Patient app
                </Link>
                {current && current.to !== '/app' && (
                  <>
                    <ChevronRight className="size-4 text-slate-300" aria-hidden="true" />
                    <span className="font-medium text-slate-900">{current.label}</span>
                  </>
                )}
              </nav>
            </div>
            <div className="flex items-center lg:hidden">
              <ContactIconButtons />
            </div>
            {user && (
              <Link to="/app/profile" aria-label="My profile" className="lg:hidden">
                <Avatar name={user.name} size="sm" />
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-[calc(var(--tabbar-h)+1.5rem)] sm:px-6 lg:px-8 lg:py-8">
          <Suspense fallback={<PageLoader />}>
            {/* Keyed by screen so each change plays the app-style entrance (phones only). */}
            <div key={pathname} className="max-lg:motion-safe:animate-[page-in_220ms_ease-out]">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>

      {/* Bottom tab bar (phones and tablets) */}
      <nav
        aria-label="App (mobile)"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
          {TABS.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.to === '/app'} className={tabClass}>
                {({ isActive }) => (
                  <TabContent icon={item.icon} label={item.mobileLabel!} active={isActive} />
                )}
              </NavLink>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(true)}
              className={tabClass({ isActive: moreActive })}
            >
              <TabContent icon={LayoutGrid} label="More" active={moreActive} />
            </button>
          </li>
        </ul>
      </nav>

      <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="theme-site">
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {MORE.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    'flex h-full flex-col gap-2 rounded-xl border p-3.5 text-sm font-medium transition-colors',
                    current === item
                      ? 'border-brand-200 bg-brand-50 text-brand-700'
                      : 'border-slate-200 text-slate-800 hover:bg-slate-50',
                  )}
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <item.icon className="size-5" aria-hidden="true" />
                  </span>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-2.5">
            <a
              href={`tel:${emergencyPhone}`}
              className="flex items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-3 text-red-800"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
                <Phone className="size-4" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-xs font-medium text-red-700">Emergency · 24×7</span>
                <span className="block text-sm font-semibold">{emergencyPhone}</span>
              </span>
            </a>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/"
                onClick={() => setMoreOpen(false)}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Globe className="size-4" aria-hidden="true" />
                Website
              </Link>
              <button
                type="button"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {logout.isPending ? (
                  <Spinner className="size-4" />
                ) : (
                  <LogOut className="size-4" aria-hidden="true" />
                )}
                Sign out
              </button>
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}

const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
    isActive ? 'text-brand-700' : 'text-slate-500 hover:text-slate-800',
  );

function TabContent({
  icon: Icon,
  label,
  active,
}: {
  icon: NavItem['icon'];
  label: string;
  active: boolean;
}) {
  return (
    <>
      <span
        className={cn(
          'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
          active && 'bg-brand-50',
        )}
      >
        <Icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
      </span>
      {label}
    </>
  );
}

function AppBrand() {
  return (
    <Link to="/app" className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">
        {site.name.charAt(0)}
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-slate-900">{site.name}</span>
        <span className="block text-[11px] text-slate-500">Patient app</span>
      </span>
    </Link>
  );
}
