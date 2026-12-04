import { LogOut, Plus } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar, Button } from '@/components/ui';
import { site } from '@/config/site';
import { useAuth, useLogout } from '@/features/auth';
import { cn } from '@/lib/cn';

import type { NavItem } from './navigation';

interface PanelLayoutProps {
  variant: 'patient' | 'admin';
  subtitle: string;
  nav: NavItem[];
  sidebarFooter?: ReactNode;
}

/**
 * Signed-in shell shared by both panels.
 * Desktop: sidebar + header. Phone: compact header + bottom tab bar (the "app" view).
 */
export function PanelLayout({ variant, subtitle, nav, sidebarFooter }: PanelLayoutProps) {
  const { user } = useAuth();
  const logout = useLogout();
  const dark = variant === 'admin';
  const rootPath = nav[0]?.to;

  return (
    <div className="min-h-screen lg:flex">
      <aside
        className={cn(
          'sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-7 overflow-y-auto px-4 py-6 lg:flex',
          dark ? 'bg-slate-900' : 'border-r border-slate-200 bg-white',
        )}
      >
        <Brand subtitle={subtitle} dark={dark} />
        <nav aria-label="Main" className="flex flex-col gap-1 text-sm font-medium">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === rootPath}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors',
                  dark
                    ? isActive
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    : isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-700 hover:bg-slate-100',
                )
              }
            >
              <item.icon className="size-[18px]" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        {sidebarFooter && <div className="mt-auto">{sidebarFooter}</div>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header
          className={cn(
            'sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b px-4 lg:justify-end lg:px-8',
            dark
              ? 'border-slate-800 bg-slate-900 lg:border-slate-200 lg:bg-white'
              : 'border-slate-200 bg-white',
          )}
        >
          <div className="lg:hidden">
            <Brand subtitle={subtitle} dark={dark} />
          </div>
          {user && (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p
                  className={cn(
                    'text-sm font-medium',
                    dark ? 'text-white lg:text-slate-900' : 'text-slate-900',
                  )}
                >
                  {user.name}
                </p>
                <p
                  className={cn(
                    'text-xs capitalize',
                    dark ? 'text-slate-400 lg:text-slate-600' : 'text-slate-600',
                  )}
                >
                  {user.role}
                </p>
              </div>
              <Avatar name={user.name} size="sm" />
              <Button
                variant="ghost"
                size="sm"
                aria-label="Sign out"
                isLoading={logout.isPending}
                onClick={() => logout.mutate()}
                className={cn(
                  dark && 'text-slate-300 hover:bg-slate-800 lg:text-slate-700 lg:hover:bg-slate-100',
                )}
              >
                {!logout.isPending && <LogOut className="size-4" aria-hidden="true" />}
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <nav
        aria-label="Main (mobile)"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {nav
          .filter((item) => item.mobileLabel)
          .slice(0, 4)
          .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === rootPath}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold',
                  isActive ? 'text-brand-600' : 'text-slate-500',
                )
              }
            >
              <item.icon className="size-[22px]" aria-hidden="true" />
              {item.mobileLabel}
            </NavLink>
          ))}
      </nav>
    </div>
  );
}

function Brand({ subtitle, dark }: { subtitle: string; dark: boolean }) {
  return (
    <div className="flex items-center gap-2.5 lg:px-2">
      <span className="flex size-9 items-center justify-center rounded-[10px] bg-brand-600 text-white">
        <Plus className="size-5" strokeWidth={3} aria-hidden="true" />
      </span>
      <div className="leading-tight">
        <p className={cn('font-bold', dark ? 'text-white' : 'text-slate-900')}>{site.name}</p>
        <p className={cn('text-xs', dark ? 'text-slate-400' : 'text-slate-600')}>{subtitle}</p>
      </div>
    </div>
  );
}
