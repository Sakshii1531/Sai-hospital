import {
  ArrowUpRight,
  BadgePercent,
  CalendarPlus,
  ChevronRight,
  CircleUserRound,
  FlaskConical,
  House,
  LayoutGrid,
  LogIn,
  MapPin,
  Phone,
  Stethoscope,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import floatingPillsImg from '@/assets/hero/floating-pills.png';
import { PageLoader } from '@/components/feedback';
import { FacebookIcon, InstagramIcon, LinkedinIcon, XIcon } from '@/components/icons/SocialIcons';
import { Avatar, BottomSheet, buttonStyles } from '@/components/ui';
import { site } from '@/config/site';
import { useAuth } from '@/features/auth';
import { useDepartments } from '@/features/departments';
import { usePublicFaqs } from '@/features/faqs';
import { NewsletterForm } from '@/features/newsletter';
import { useContacts, useSiteSettings } from '@/features/settings';
import { ContactBar, ContactIconButtons } from '@/features/support';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';

import { BackButton } from './BackButton';
import { findCurrentItem, siteNav } from './navigation';

/** Centred page width used by every section of the website. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>{children}</div>;
}

/** Layout route for ordinary pages: the content in the site's container with page spacing. */
export function ContainedPage() {
  return (
    <Container className="py-4 sm:py-6 lg:py-10">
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

/**
 * The public hospital website, with two separate presentations:
 * - desktop (lg and up): a classic website (top bar, header menu, footer);
 * - phones and tablets: an app (app header with back button, bottom navigation, "More" sheet,
 *   slide-in page changes, no footer).
 * Pages are shared; only the chrome around them differs, and each part renders for one only.
 * Patients' own pages live in the separate patient app (/app).
 */
export function SiteLayout() {
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const [moreOpen, setMoreOpen] = useState(false);

  // A new page starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site app-shell flex min-h-dvh flex-col bg-white text-slate-900 lg:bg-brand-50/50">
      {isDesktop ? (
        <>
          <ContactBar />
          <SiteHeader />
        </>
      ) : (
        <MobileAppHeader />
      )}
      <main className="flex-1 bg-brand-50/50 lg:bg-transparent pb-[calc(var(--tabbar-h)+0.5rem)] lg:pb-0">
        <Suspense fallback={<PageLoader />}>
          {/* Keyed by page so each screen change plays the app-style entrance (phones only). */}
          <div key={pathname} className="max-lg:motion-safe:animate-[page-in_220ms_ease-out]">
            <Outlet />
          </div>
        </Suspense>
      </main>
      {isDesktop ? (
        <SiteFooter />
      ) : (
        <>
          <MobileBottomNav moreOpen={moreOpen} onOpenMore={() => setMoreOpen(true)} />
          <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
        </>
      )}
    </div>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'inline-flex h-9 items-center rounded-full px-4 text-sm font-medium transition-colors',
    isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  );

/**
 * Desktop website header: a floating pill. The sticky strip around it is transparent, so the
 * page scrolls visibly behind and around the pill.
 */
function SiteHeader() {
  const { user } = useAuth();
  return (
    <header className="pointer-events-none sticky top-0 z-30 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3">
      <Container>
        <div className="pointer-events-auto flex h-16 items-center gap-6 rounded-full border border-slate-200/80 bg-white/85 pr-2.5 pl-3 shadow-lg shadow-slate-900/5 ring-1 ring-white/60 backdrop-blur-md">
          <Logo />
          <nav aria-label="Main" className="flex flex-1 items-center justify-center gap-1">
            {siteNav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <OpenAppLink className="rounded-full" />
            ) : (
              <Link to="/app/login" className={cn(buttonStyles({ variant: 'ghost' }), 'rounded-full')}>
                Sign in
              </Link>
            )}
            <Link to="/app/book" className={cn(buttonStyles(), 'h-11 rounded-full px-5 lg:h-11')}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Book appointment
            </Link>
          </div>
        </div>
      </Container>
    </header>
  );
}

/** Signed-in patients jump from the website into the patient app. */
function OpenAppLink({ className, onClick }: { className?: string; onClick?: () => void }) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Link
      to={user.role === 'admin' ? '/admin' : '/app'}
      onClick={onClick}
      className={cn(buttonStyles({ variant: 'secondary' }), className)}
    >
      <Avatar name={user.name} size="sm" className="-ml-1.5 size-6 text-[10px]" />
      {user.role === 'admin' ? 'Admin console' : 'Open app'}
      <ArrowUpRight className="size-4 text-slate-400" aria-hidden="true" />
    </Link>
  );
}

// ── Phones and tablets: the app ─────────────────────────────────────────────

const touchRow = (active: boolean) =>
  cn(
    'flex min-h-12 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors',
    active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 active:bg-slate-100',
  );

/** App header: logo on Home; a back button and the screen title everywhere else. */
function MobileAppHeader() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const isHome = pathname === '/';
  const title = findCurrentItem(siteNav, pathname)?.label ?? site.name;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="flex h-14 items-center gap-1 px-3">
        {isHome ? (
          <div className="pl-1">
            <Logo />
          </div>
        ) : (
          <>
            <BackButton fallback="/" />
            <p className="truncate text-[17px] font-semibold text-slate-900" aria-hidden="true">
              {title}
            </p>
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          <ContactIconButtons />
          <Link
            to={user ? (user.role === 'admin' ? '/admin' : '/app') : '/app/login'}
            aria-label={user ? 'Open patient app' : 'Sign in'}
            className="inline-flex size-10 items-center justify-center rounded-full text-slate-700 active:bg-slate-100"
          >
            {user ? (
              <Avatar name={user.name} size="sm" />
            ) : (
              <CircleUserRound className="size-6" aria-hidden="true" />
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}

const TABS = [
  { to: '/', label: 'Home', icon: House },
  { to: '/doctors', label: 'Doctors', icon: Stethoscope },
  { to: '/tests', label: 'Tests', icon: FlaskConical },
];

/** Bottom navigation with a raised Book button in the middle. */
function MobileBottomNav({ moreOpen, onOpenMore }: { moreOpen: boolean; onOpenMore: () => void }) {
  const { pathname } = useLocation();
  const inMore = ['/membership', '/contact'].includes(pathname);
  const tab = (active: boolean) =>
    cn(
      'flex h-full w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
      active ? 'text-brand-700' : 'text-slate-500',
    );
  const icon = (Icon: LucideIcon, active: boolean) => (
    <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', active && 'bg-brand-50')}>
      <Icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
    </span>
  );

  return (
    <nav
      aria-label="App navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
        {TABS.slice(0, 2).map((t) => (
          <li key={t.to}>
            <NavLink to={t.to} end={t.to === '/'} className={({ isActive }) => tab(isActive)}>
              {({ isActive }) => (
                <>
                  {icon(t.icon, isActive)}
                  {t.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li className="flex justify-center">
          <Link
            to="/app/book"
            aria-label="Book appointment"
            className="flex flex-col items-center gap-1 text-[11px] font-semibold text-brand-700"
          >
            <span className="-mt-5 flex size-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg shadow-brand-800/30 ring-4 ring-white active:scale-95">
              <CalendarPlus className="size-6" aria-hidden="true" />
            </span>
            Book
          </Link>
        </li>
        {TABS.slice(2).map((t) => (
          <li key={t.to}>
            <NavLink to={t.to} className={({ isActive }) => tab(isActive)}>
              {({ isActive }) => (
                <>
                  {icon(t.icon, isActive)}
                  {t.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            onClick={onOpenMore}
            className={tab(inMore)}
          >
            {icon(LayoutGrid, inMore)}
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Everything else, in a sheet: more pages, account and the emergency number. */
function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { emergencyPhone } = useContacts();
  const { user } = useAuth();
  const { pathname } = useLocation();
  return (
    <BottomSheet open={open} onClose={onClose} title="More">
      <div className="theme-site space-y-4">
        <div className="space-y-1">
          {[
            { to: '/membership', label: 'Membership plans', icon: BadgePercent },
            { to: '/contact', label: 'Contact & branches', icon: MapPin },
          ].map((item) => (
            <Link key={item.to} to={item.to} onClick={onClose} className={touchRow(pathname === item.to)}>
              <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <item.icon className="size-5" aria-hidden="true" />
              </span>
              {item.label}
              <ChevronRight className="ml-auto size-5 text-slate-300" aria-hidden="true" />
            </Link>
          ))}
        </div>
        <div className="border-t border-slate-100 pt-4">
          {user ? (
            <OpenAppLink className="h-12 w-full" onClick={onClose} />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link to="/app/login" onClick={onClose} className={cn(buttonStyles({ size: 'lg' }), 'w-full')}>
                <LogIn className="size-4" aria-hidden="true" />
                Sign in
              </Link>
              <Link
                to="/app/register"
                onClick={onClose}
                className={cn(buttonStyles({ variant: 'secondary', size: 'lg' }), 'w-full')}
              >
                <UserPlus className="size-4" aria-hidden="true" />
                Register
              </Link>
            </div>
          )}
        </div>
        <a
          href={`tel:${emergencyPhone}`}
          className="flex min-h-14 items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-3 text-red-800"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
            <Phone className="size-5" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-xs font-medium text-red-700">Emergency · 24×7</span>
            <span className="block font-semibold">{emergencyPhone}</span>
          </span>
        </a>
      </div>
    </BottomSheet>
  );
}

const footerLink = 'text-sm text-slate-700 transition-colors hover:text-brand-700';

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-[1.75rem] leading-tight font-bold tracking-tight text-slate-900">{title}</h2>
      <ul className="mt-4 space-y-4">{children}</ul>
    </div>
  );
}

/**
 * Desktop website footer: a light band with link columns (site, specialities, FAQs, contact)
 * and the newsletter sign-up with social links; then a white band with the hospital's name, an
 * accessibility note and the copyright.
 */
function SiteFooter() {
  const { supportPhone, emergencyPhone, supportEmail } = useContacts();
  const settings = useSiteSettings().data;
  const departments = useDepartments({ page: 1, limit: 5 });
  const faqs = usePublicFaqs();
  const year = new Date().getFullYear();

  const socials = [
    { url: settings?.instagramUrl, label: 'Instagram', Icon: InstagramIcon },
    { url: settings?.xUrl, label: 'X', Icon: XIcon },
    { url: settings?.facebookUrl, label: 'Facebook', Icon: FacebookIcon },
    { url: settings?.linkedinUrl, label: 'LinkedIn', Icon: LinkedinIcon },
  ].filter((s): s is typeof s & { url: string } => Boolean(s.url));

  return (
    <footer>
      <div className="bg-slate-100">
        <Container className="grid grid-cols-4 gap-x-10 gap-y-6 pt-6 pb-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.7fr)]">
          <FooterColumn title={site.name}>
            {siteNav.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className={footerLink}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/app/book" className={footerLink}>
                Book appointment
              </Link>
            </li>
          </FooterColumn>

          <FooterColumn title="Specialities">
            {(departments.data?.items ?? []).map((d) => (
              <li key={d.id}>
                <Link to={`/doctors?departmentId=${d.id}`} className={footerLink}>
                  {d.name}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/doctors" className={footerLink}>
                All doctors
              </Link>
            </li>
          </FooterColumn>

          <FooterColumn title="FAQs">
            {(faqs.data ?? []).slice(0, 5).map((f) => (
              <li key={f.id}>
                <Link to={`/#faq-${f.id}`} className={cn(footerLink, 'line-clamp-2')}>
                  {f.question}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/#faqs" className={footerLink}>
                All questions
              </Link>
            </li>
          </FooterColumn>

          <FooterColumn title="Contact Us">
            <li>
              <a href={`tel:${supportPhone}`} className={footerLink}>
                Click to Call
              </a>
            </li>
            <li>
              <a href={`tel:${emergencyPhone}`} className={footerLink}>
                Emergency: {emergencyPhone}
              </a>
            </li>
            {supportEmail && (
              <li>
                <a href={`mailto:${supportEmail}`} className={cn(footerLink, 'break-all')}>
                  {supportEmail}
                </a>
              </li>
            )}
            <li>
              <Link to="/contact" className={footerLink}>
                Branches & directions
              </Link>
            </li>
          </FooterColumn>

          <div className="relative col-span-4 xl:col-span-1">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">Good news for your inbox</h2>
            <p className="mt-2 text-base text-slate-700">
              Sign up for our newsletter for health tips and offers.
            </p>
            <div className="mt-3 max-w-xl xl:max-w-none">
              <NewsletterForm />
            </div>
            <div className="mt-4 flex items-start justify-between gap-6">
              {socials.length > 0 && (
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-brand-600">Follow {site.name}</h2>
                  <ul className="mt-5 flex items-center gap-5">
                    {socials.map(({ url, label, Icon }) => (
                      <li key={label}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer noopener"
                          aria-label={`${site.name} on ${label}`}
                          className="text-slate-500 transition-colors hover:text-brand-700"
                        >
                          <Icon className="size-7" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="ml-auto -mt-24 hidden origin-bottom-right scale-95 xl:block">
                <img
                  src={floatingPillsImg}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none h-52 w-48 object-contain drop-shadow-lg"
                />
              </div>
            </div>
          </div>
        </Container>
      </div>

      <div className="bg-white">
        <Container className="pt-4 pb-3">
          <p className="text-xl font-bold tracking-tight text-brand-700">{site.name}</p>
          <hr className="mt-2 border-slate-200" />
          <p className="mt-2.5 max-w-5xl text-sm leading-relaxed text-slate-800">
            {site.name} works to make its website accessible to all, including people with disabilities. If
            you are having difficulty using this website, please call{' '}
            <a href={`tel:${supportPhone}`} className="underline underline-offset-2 hover:text-brand-700">
              {supportPhone}
            </a>
            {supportEmail && (
              <>
                {' '}
                or email us at{' '}
                <a
                  href={`mailto:${supportEmail}`}
                  className="underline underline-offset-2 hover:text-brand-700"
                >
                  {supportEmail}
                </a>
              </>
            )}{' '}
            so that we can help you another way.
          </p>
          <p className="mt-3 text-sm font-bold text-slate-900">
            Copyright ©{year} {site.name}. All rights reserved.
          </p>
        </Container>
      </div>
    </footer>
  );
}
