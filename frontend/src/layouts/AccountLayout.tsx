import { LogOut } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';

import { Avatar, Spinner } from '@/components/ui';
import { useAuth, useLogout } from '@/features/auth';
import { useIsInstalledApp } from '@/hooks/use-installed-app';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import { contactLine } from '@/lib/format';

import { AppLayout } from './AppLayout';
import { accountNav } from './navigation';
import { Container, SiteLayout } from './SiteLayout';

/**
 * A signed-in patient's pages (/my-profile, /my-appointments, /book-appointment…).
 * - phones and tablets (browser or installed): the mobile app shell, via SiteLayout;
 * - desktop browser: part of the website: same header, menu and footer as every other page;
 * - the installed app in a desktop window: the app layout (sidebar).
 */
export function AccountLayout() {
  const isInstalledApp = useIsInstalledApp();
  const isDesktop = useIsDesktop();
  return isInstalledApp && isDesktop ? <AppLayout /> : <SiteLayout />;
}

/** Phones and tablets: a screen of the mobile app, with comfortable side margins. */
function MobileScreen() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-4 pb-6 sm:px-6">
      <Outlet />
    </div>
  );
}

/**
 * Desktop website: the page width plus a "My account" card with the patient and their pages on
 * the left. Mobile app: the screen as it is (the tab bar and "More" sheet do the navigating).
 * Installed desktop app: the page as it is (the sidebar does).
 */
export function AccountFrame() {
  const isInstalledApp = useIsInstalledApp();
  const isDesktop = useIsDesktop();
  if (!isDesktop) return <MobileScreen />;
  if (isInstalledApp) return <Outlet />;
  return (
    <Container className="py-10">
      <div className="grid grid-cols-[15.5rem_minmax(0,1fr)] items-start gap-8">
        <AccountSideMenu />
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </Container>
  );
}

/**
 * Actions such as booking a visit or ordering tests: on the desktop website a full-width page of
 * their own (no account menu beside it); in the mobile app a screen; in the desktop app as it is.
 */
export function ActionFrame() {
  const isInstalledApp = useIsInstalledApp();
  const isDesktop = useIsDesktop();
  if (!isDesktop) return <MobileScreen />;
  if (isInstalledApp) return <Outlet />;
  return (
    <Container className="py-10">
      <div className="mx-auto max-w-5xl">
        <Outlet />
      </div>
    </Container>
  );
}

function AccountSideMenu() {
  const { user } = useAuth();
  const logout = useLogout();
  return (
    <aside className="sticky top-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {user && (
        <div className="flex items-center gap-3 border-b border-slate-100 bg-brand-50/60 p-4">
          <Avatar name={user.name} src={mediaUrl(user.photoUrl)} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{contactLine(user)}</p>
          </div>
        </div>
      )}
      <nav aria-label="My account" className="p-2">
        <ul className="space-y-0.5">
          {accountNav.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                    isActive
                      ? 'bg-brand-600 font-medium text-white'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  )
                }
              >
                <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-slate-100 p-2">
        <button
          type="button"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
          className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
        >
          {logout.isPending ? (
            <Spinner className="size-[18px]" />
          ) : (
            <LogOut className="size-[18px]" aria-hidden="true" />
          )}
          Sign out
        </button>
      </div>
    </aside>
  );
}
