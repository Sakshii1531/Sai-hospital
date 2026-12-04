import { CalendarPlus, ChevronDown, LogIn, LogOut, MapPin, Menu, Phone, Siren, UserPlus } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar, BottomSheet, buttonStyles, Spinner } from '@/components/ui';
import { site } from '@/config/site';
import { useAuth, useLogout } from '@/features/auth';
import { useBranches } from '@/features/branches';
import { cn } from '@/lib/cn';

import { accountNav, siteNav } from './navigation';

/** Centred page width used by every section of the website. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>{children}</div>;
}

/** Layout route for ordinary pages: the content in the site's container with page spacing. */
export function ContainedPage() {
  return (
    <Container className="py-6 sm:py-8 lg:py-10">
      <Outlet />
    </Container>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={`${site.name} home`}>
      <span
        className={cn(
          'flex size-9 items-center justify-center rounded-lg text-base font-bold',
          light ? 'bg-white text-brand-700' : 'bg-brand-600 text-white',
        )}
      >
        {site.name.charAt(0)}
      </span>
      <span className={cn('text-lg font-semibold tracking-tight', light ? 'text-white' : 'text-slate-900')}>
        {site.name}
      </span>
    </Link>
  );
}

/** The patient website: public pages for everyone, plus "My account" once signed in. */
export function SiteLayout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // A new page starts at the top, like a normal website.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site flex min-h-dvh flex-col bg-white text-slate-900">
      <TopBar />
      <SiteHeader onOpenMenu={() => setMenuOpen(true)} />
      <main className="flex-1 bg-brand-50/50">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </div>
  );
}

function TopBar() {
  return (
    <div className="hidden bg-brand-800 text-xs text-brand-100 md:block">
      <Container className="flex h-9 items-center justify-between gap-4">
        <a href={`tel:${site.emergencyPhone}`} className="inline-flex items-center gap-1.5 hover:text-white">
          <Siren className="size-3.5 text-red-400" aria-hidden="true" />
          Emergency 24×7: <span className="font-semibold text-white">{site.emergencyPhone}</span>
        </a>
        <span className="inline-flex items-center gap-1.5">
          <CalendarPlus className="size-3.5" aria-hidden="true" />
          Book appointments online, any time
        </span>
      </Container>
    </div>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative inline-flex h-16 items-center text-sm font-medium transition-colors',
    isActive
      ? 'text-brand-700 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand-600'
      : 'text-slate-600 hover:text-slate-900',
  );

function SiteHeader({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <Container className="flex h-16 items-center gap-6">
        <Logo />
        <nav aria-label="Main" className="hidden flex-1 items-center justify-center gap-7 lg:flex">
          {siteNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          {!user && (
            <Link to="/login" className={cn(buttonStyles({ variant: 'ghost' }), 'hidden sm:inline-flex')}>
              Sign in
            </Link>
          )}
          <Link to="/book" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book appointment
          </Link>
          {user && <AccountMenu />}
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open menu"
            className="inline-flex size-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="size-6" aria-hidden="true" />
          </button>
        </div>
      </Container>
    </header>
  );
}

/** Desktop account dropdown. */
function AccountMenu() {
  const { user } = useAuth();
  const logout = useLogout();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  return (
    <div ref={box} className="relative hidden lg:block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg py-1 pr-2 pl-1 hover:bg-slate-100"
      >
        <Avatar name={user.name} size="sm" />
        <span className="max-w-32 truncate text-sm font-medium text-slate-800">
          {user.name.split(' ')[0]}
        </span>
        <ChevronDown className="size-4 text-slate-500" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <div className="py-1">
            {accountNav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                <item.icon className="size-4 text-slate-400" aria-hidden="true" />
                {item.label}
              </Link>
            ))}
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
          >
            {logout.isPending ? (
              <Spinner className="size-4" />
            ) : (
              <LogOut className="size-4 text-slate-400" aria-hidden="true" />
            )}
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Phones and tablets: the whole menu in a sheet. */
function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const logout = useLogout();
  const { pathname } = useLocation();
  const rowClass = (active: boolean) =>
    cn(
      'flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] font-medium',
      active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50',
    );

  return (
    <BottomSheet open={open} onClose={onClose} title="Menu">
      <div className="theme-site space-y-5">
        <Link to="/book" onClick={onClose} className={cn(buttonStyles({ size: 'lg' }), 'w-full')}>
          <CalendarPlus className="size-4" aria-hidden="true" />
          Book appointment
        </Link>
        <nav aria-label="Main (mobile)" className="space-y-0.5">
          {siteNav.map((item) => (
            <Link key={item.to} to={item.to} onClick={onClose} className={rowClass(pathname === item.to)}>
              <item.icon className="size-5 text-slate-400" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-slate-100 pt-4">
          {user ? (
            <>
              <div className="mb-2 flex items-center gap-3 px-3">
                <Avatar name={user.name} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
                  <p className="truncate text-xs text-slate-500">{user.email}</p>
                </div>
              </div>
              <div className="space-y-0.5">
                {accountNav.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onClose}
                    className={rowClass(pathname === item.to)}
                  >
                    <item.icon className="size-5 text-slate-400" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  disabled={logout.isPending}
                  onClick={() => logout.mutate(undefined, { onSettled: onClose })}
                  className={cn(rowClass(false), 'w-full')}
                >
                  <LogOut className="size-5 text-slate-400" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link to="/login" onClick={onClose} className={buttonStyles({ variant: 'secondary' })}>
                <LogIn className="size-4" aria-hidden="true" />
                Sign in
              </Link>
              <Link to="/register" onClick={onClose} className={buttonStyles({ variant: 'secondary' })}>
                <UserPlus className="size-4" aria-hidden="true" />
                Register
              </Link>
            </div>
          )}
        </div>
        <a
          href={`tel:${site.emergencyPhone}`}
          className="flex items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-3 text-red-800"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
            <Phone className="size-4" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-xs font-medium text-red-700">Emergency · 24×7</span>
            <span className="block text-sm font-semibold">{site.emergencyPhone}</span>
          </span>
        </a>
      </div>
    </BottomSheet>
  );
}

function SiteFooter() {
  const branches = useBranches({ page: 1, limit: 10 });
  const year = new Date().getFullYear();
  return (
    <footer className="bg-brand-800 text-brand-100">
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Logo light />
          <p className="text-sm text-brand-200">
            Consultations, diagnostics and memberships at {site.name}. Book online and get your reports on any
            device.
          </p>
          <a
            href={`tel:${site.emergencyPhone}`}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            <Siren className="size-4" aria-hidden="true" />
            Emergency: {site.emergencyPhone}
          </a>
        </div>
        <FooterList title="Explore" links={siteNav.map((i) => ({ to: i.to, label: i.label }))} />
        <FooterList
          title="For patients"
          links={[
            { to: '/book', label: 'Book appointment' },
            { to: '/account', label: 'My account' },
            { to: '/lab-orders', label: 'Lab reports' },
            { to: '/billing', label: 'Bills & payments' },
          ]}
        />
        <div>
          <h2 className="text-sm font-semibold text-white">Our branches</h2>
          <ul className="mt-4 space-y-4 text-sm">
            {(branches.data?.items ?? []).map((b) => (
              <li key={b.id} className="flex gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand-300" aria-hidden="true" />
                <span>
                  <span className="block font-medium text-white">{b.name}</span>
                  <span className="block text-brand-200">
                    {b.address}, {b.city}
                  </span>
                  <a href={`tel:${b.phone}`} className="text-brand-200 hover:text-white">
                    {b.phone}
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
      <div className="border-t border-brand-700">
        <Container className="flex flex-col gap-2 py-5 text-xs text-brand-300 sm:flex-row sm:justify-between">
          <p>
            © {year} {site.name}. All rights reserved.
          </p>
          <p>Your medical information is kept private and secure.</p>
        </Container>
      </div>
    </footer>
  );
}

function FooterList({ title, links }: { title: string; links: Array<{ to: string; label: string }> }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      <ul className="mt-4 space-y-2.5 text-sm">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="text-brand-200 hover:text-white">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
