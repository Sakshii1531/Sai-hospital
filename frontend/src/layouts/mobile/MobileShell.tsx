import {
  CalendarDays,
  CalendarPlus,
  CircleUserRound,
  FileText,
  FlaskConical,
  House,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { Suspense, useEffect, useSyncExternalStore } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Avatar } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { useSupportReplyAlerts } from '@/features/support';
import { cn } from '@/lib/cn';
import { BackButton } from '@/layouts/BackButton';
import { mediaUrl } from '@/lib/media';

interface Tab {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Guests explore the hospital; signed-in patients get their visits and reports one tap away. */
const GUEST_TABS: [Tab, Tab, Tab] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope },
  { to: '/tests', label: 'Lab tests', icon: FlaskConical },
];
const PATIENT_TABS: [Tab, Tab, Tab] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/my-appointments', label: 'Visits', icon: CalendarDays },
  { to: '/my-reports', label: 'Reports', icon: FileText },
];

/** The Profile tab's page; account pages reached from it keep the tab lit. */
const PROFILE_PATH = '/me';
const PROFILE_SECTION = [
  PROFILE_PATH,
  '/my-account',
  '/my-profile',
  '/my-bills',
  '/my-membership',
  '/my-family',
  '/order-tests',
  '/faqs',
];

/** Where Back goes when a screen was opened directly: account pages to Profile, the rest Home. */
const backFallback = (pathname: string) =>
  pathname !== PROFILE_PATH && PROFILE_SECTION.some((to) => isActivePath(to, pathname)) ? PROFILE_PATH : '/';

const isActivePath = (to: string, pathname: string) =>
  to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);

/**
 * Whether the on-screen keyboard is up (the visual viewport shrinks well below the window).
 * The tab bar steps aside so it doesn't ride on top of the keyboard while typing.
 */
function useKeyboardOpen() {
  return useSyncExternalStore(
    (onChange) => {
      const vv = window.visualViewport;
      vv?.addEventListener('resize', onChange);
      return () => vv?.removeEventListener('resize', onChange);
    },
    () => {
      const vv = window.visualViewport;
      return vv ? vv.height < window.innerHeight * 0.75 : false;
    },
    () => false,
  );
}

/**
 * The mobile app: what phones and tablets (and the installed app) see instead of the desktop
 * website. Full-screen, no website header or footer:
 * - no top bar: every screen but Home starts with a back arrow, then its own heading (below the
 *   status bar / notch);
 * - each screen slides in;
 * - a bottom tab bar with a raised "Book" button in the middle and a Profile tab (the signed-in
 *   person's photo) that opens the Profile page with everything else, support chat included;
 *   it carries a badge for unread support replies.
 * Same routes, data and features as the desktop website; only the presentation differs.
 */
export function MobileShell() {
  const { pathname } = useLocation();

  // A new screen starts at the top.
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site app-shell flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <main
        className={cn(
          'flex-1 pb-[calc(var(--tabbar-h)+1rem)]',
          // No app bar: screens start below the status bar / notch. Home's header pads itself.
          pathname !== '/' && 'pt-[env(safe-area-inset-top)]',
        )}
      >
        <Suspense fallback={<PageLoader />}>
          {/* Keyed by screen so every change plays the app-style entrance. */}
          <div key={pathname} className="motion-safe:animate-[screen-in_260ms_cubic-bezier(0.2,0.8,0.2,1)]">
            {pathname !== '/' && (
              <div className="-mb-2 mx-auto flex h-11 max-w-2xl items-end px-4 sm:px-6">
                <BackButton fallback={backFallback(pathname)} className="text-slate-800" />
              </div>
            )}
            <Outlet />
          </div>
        </Suspense>
      </main>
      <TabBar />
    </div>
  );
}

function TabBar() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const keyboardOpen = useKeyboardOpen();
  const [first, second, third] = user?.role === 'patient' ? PATIENT_TABS : GUEST_TABS;
  const navigate = useNavigate();
  // Support replies: alerts in the background, a badge on the Profile tab (where the chat is).
  const unread = useSupportReplyAlerts(() => navigate(PROFILE_PATH));
  const bookActive = isActivePath('/book-appointment', pathname);
  const profileActive = PROFILE_SECTION.some((to) => isActivePath(to, pathname));

  return (
    <nav
      aria-label="App"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-200 select-none',
        keyboardOpen && 'translate-y-full',
      )}
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 items-stretch">
        <TabLink tab={first} />
        <TabLink tab={second} />
        <li className="relative flex justify-center">
          {/* The main action: a raised round button over the bar. */}
          <Link
            to="/book-appointment"
            aria-current={bookActive ? 'page' : undefined}
            className="group -mt-5 flex flex-col items-center gap-1 text-[11px] font-semibold text-brand-700"
          >
            <span
              className={cn(
                'flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg ring-4 shadow-brand-700/30 ring-white transition-transform duration-150 group-active:scale-90',
              )}
            >
              <CalendarPlus className="size-6" aria-hidden="true" />
            </span>
            Book
          </Link>
        </li>
        <TabLink tab={third} />
        <li>
          <Link
            to={PROFILE_PATH}
            aria-current={profileActive ? 'page' : undefined}
            aria-label={
              unread > 0 ? `Profile, ${unread} unread support repl${unread === 1 ? 'y' : 'ies'}` : undefined
            }
            className={cn(tabClass(profileActive), 'relative')}
          >
            {unread > 0 && (
              <span className="absolute top-1.5 left-1/2 z-10 ml-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-white">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
            {user ? (
              <>
                {/* The signed-in person's photo is the tab icon, ringed when active. */}
                <span className="flex h-7 items-center justify-center">
                  <Avatar
                    name={user.name}
                    src={mediaUrl(user.photoUrl)}
                    size="sm"
                    className={cn(
                      'size-7 text-[10px] ring-2 transition-all duration-200',
                      profileActive ? 'ring-brand-600' : 'ring-transparent',
                    )}
                  />
                </span>
                <span className={profileActive ? 'font-semibold' : undefined}>Profile</span>
              </>
            ) : (
              <TabContent icon={CircleUserRound} label="Profile" active={profileActive} />
            )}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function TabLink({ tab }: { tab: Tab }) {
  return (
    <li>
      <NavLink to={tab.to} end={tab.to === '/'} className={({ isActive }) => tabClass(isActive)}>
        {({ isActive }) => <TabContent icon={tab.icon} label={tab.label} active={isActive} />}
      </NavLink>
    </li>
  );
}

const tabClass = (active: boolean) =>
  cn(
    'flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95',
    active ? 'text-brand-700' : 'text-slate-500',
  );

function TabContent({ icon: Icon, label, active }: { icon: LucideIcon; label: string; active: boolean }) {
  return (
    <>
      <span
        className={cn(
          'flex h-7 w-14 items-center justify-center rounded-full transition-all duration-200',
          active ? 'scale-100 bg-brand-100/70' : 'scale-90 bg-transparent',
        )}
      >
        <Icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
      </span>
      <span className={active ? 'font-semibold' : undefined}>{label}</span>
    </>
  );
}
