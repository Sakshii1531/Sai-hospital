import { ChevronRight, Globe, LogOut } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar, Spinner } from '@/components/ui';
import { BrandMark, useSiteLogo, useSiteName } from '@/features/settings';
import { useAuth, useLogout } from '@/features/auth';
import { NotificationsBell } from '@/features/inbox';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import { contactLine } from '@/lib/format';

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

/**
 * The installed patient app in a desktop or laptop window: a sidebar with every patient page and
 * a slim breadcrumb header. (Phones and tablets get the mobile app shell instead; see
 * AccountLayout and MobileShell.)
 */
export function AppLayout() {
  const { user } = useAuth();
  const logout = useLogout();
  const { pathname } = useLocation();
  const current = findCurrentItem(appNav, pathname);
  const isHome = pathname === '/my-account';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site flex min-h-dvh bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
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
                      end={item.to === '/my-account'}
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
              <Link to="/my-profile" className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={user.name} src={mediaUrl(user.photoUrl)} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-900">{user.name}</span>
                  <span className="block truncate text-xs text-slate-500">{contactLine(user)}</span>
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
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-8">
            <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
              {!isHome && <BackButton fallback="/my-account" className="mr-1 size-9" />}
              <Link to="/my-account" className="text-slate-500 hover:text-slate-900">
                Patient app
              </Link>
              {current && current.to !== '/my-account' && (
                <>
                  <ChevronRight className="size-4 text-slate-300" aria-hidden="true" />
                  <span className="font-medium text-slate-900">{current.label}</span>
                </>
              )}
            </nav>
            <NotificationsBell />
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-8 py-8">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function AppBrand() {
  const siteName = useSiteName();
  const logo = useSiteLogo();
  return (
    <Link to="/my-account" className="flex items-center gap-2.5">
      <BrandMark
        className="flex size-8 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white"
        logoClassName="h-10 max-w-52"
      />
      <span className="leading-tight">
        {!logo && <span className="block text-sm font-semibold text-slate-900">{siteName}</span>}
        <span className="block text-[11px] text-slate-500">Patient app</span>
      </span>
    </Link>
  );
}
