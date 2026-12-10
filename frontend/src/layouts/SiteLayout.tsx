import { CalendarPlus, ChevronDown, ChevronRight, LogOut } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';

import floatingPillsImg from '@/assets/hero/floating-pills.png';
import { PageLoader } from '@/components/feedback';
import { FacebookIcon, InstagramIcon, LinkedinIcon, XIcon } from '@/components/icons/SocialIcons';
import { Avatar, buttonStyles, Spinner } from '@/components/ui';
import { useAuth, useLogout } from '@/features/auth';
import { NotificationsBell } from '@/features/inbox';
import { useDepartments } from '@/features/departments';
import { usePublicFaqs } from '@/features/faqs';
import { NewsletterForm } from '@/features/newsletter';
import { useContacts, useSiteName, useSiteSettings } from '@/features/settings';
import { ContactBar } from '@/features/support';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import { contactLine } from '@/lib/format';

import { BackButton } from './BackButton';
import { MobileShell } from './mobile/MobileShell';
import { accountNav, siteNav } from './navigation';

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
  const siteName = useSiteName();
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={`${siteName} home`}>
      <span
        className={cn(
          'flex size-8 items-center justify-center rounded-lg text-sm font-bold',
          light ? 'bg-white text-brand-700' : 'bg-brand-600 text-white',
        )}
      >
        {siteName.charAt(0)}
      </span>
      <span className={cn('text-base font-semibold tracking-tight', light ? 'text-white' : 'text-slate-900')}>
        {siteName}
      </span>
    </Link>
  );
}

/**
 * The public hospital website, and on desktop a signed-in patient's pages too (see AccountLayout).
 * - desktop (lg and up): a premium website: contact strip, floating pill header with the full
 *   menu and account menu, spacious sections; Home ends with the full footer, inner pages with a
 *   slim copyright strip;
 * - phones and tablets: the mobile app (MobileShell): app bar, bottom tab bar, no website chrome.
 */
export function SiteLayout() {
  const { pathname, hash } = useLocation();
  const isDesktop = useIsDesktop();

  // A new page starts at the top (unless it links to a section).
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  if (!isDesktop) return <MobileShell />;

  return (
    <div className="theme-site flex min-h-dvh flex-col bg-brand-50/50 text-slate-900">
      <ContactBar />
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>
      {/* The full footer only on Home; inner pages end with a slim copyright strip. */}
      {pathname === '/' ? <SiteFooter /> : <SlimFooter />}
    </div>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'inline-flex h-8 items-center rounded-full px-3.5 text-sm font-medium transition-colors',
    isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  );

/**
 * Desktop website header: a floating pill. The sticky strip around it is transparent, so the
 * page scrolls visibly behind and around the pill.
 */
function SiteHeader() {
  const { user } = useAuth();
  const isHome = useLocation().pathname === '/';
  return (
    <header className="pointer-events-none sticky top-0 z-30 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2">
      <Container>
        <div className="pointer-events-auto flex h-13 items-center gap-6 rounded-full border border-slate-200/80 bg-white/85 pr-2 pl-2.5 shadow-lg shadow-slate-900/5 ring-1 ring-white/60 backdrop-blur-md">
          <div className="flex items-center gap-2">
            {/* Back arrow at the left of the navbar on every page except Home. */}
            {!isHome && (
              <BackButton
                fallback="/"
                className="ml-0 size-9 bg-brand-50 text-brand-700 hover:bg-brand-100 active:bg-brand-200"
              />
            )}
            <Logo />
          </div>
          <nav aria-label="Main" className="flex flex-1 items-center justify-center gap-1">
            {siteNav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {user?.role === 'patient' && <NotificationsBell />}
            {user?.role === 'patient' ? (
              <AccountMenu />
            ) : user ? (
              <AdminConsoleLink className="rounded-full" />
            ) : (
              <Link to="/login" className={cn(buttonStyles({ variant: 'ghost' }), 'rounded-full')}>
                Sign in
              </Link>
            )}
            <Link to="/book-appointment" className={cn(buttonStyles(), 'h-9 rounded-full px-4 lg:h-9')}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Book appointment
            </Link>
          </div>
        </div>
      </Container>
    </header>
  );
}

/** Signed-in staff jump from the website to the admin console. */
function AdminConsoleLink({ className, onClick }: { className?: string; onClick?: () => void }) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Link to="/admin" onClick={onClick} className={cn(buttonStyles({ variant: 'secondary' }), className)}>
      <Avatar
        name={user.name}
        src={mediaUrl(user.photoUrl)}
        size="sm"
        className="-ml-1.5 size-6 text-[10px]"
      />
      Admin console
      <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
    </Link>
  );
}

/** Desktop: "My account" opens a menu with the patient's pages and Sign out. */
function AccountMenu() {
  const { user } = useAuth();
  const logout = useLogout();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on a page change (state reset during render), a click outside, or Esc.
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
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
  const inAccount = accountNav.some((item) => pathname.startsWith(item.to));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          buttonStyles({ variant: 'secondary' }),
          'rounded-full',
          (open || inAccount) && 'border-brand-300 bg-brand-50',
        )}
      >
        <Avatar
          name={user.name}
          src={mediaUrl(user.photoUrl)}
          size="sm"
          className="-ml-1.5 size-6 text-[10px]"
        />
        My account
        <ChevronDown
          className={cn('size-4 text-slate-400 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-40 mt-2 w-64 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 motion-safe:animate-[card-in_120ms_ease-out]"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 bg-brand-50/60 px-4 py-3">
            <Avatar name={user.name} src={mediaUrl(user.photoUrl)} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{contactLine(user)}</p>
            </div>
          </div>
          <ul className="p-1.5">
            {accountNav.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  role="menuitem"
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors',
                      isActive
                        ? 'bg-brand-50 font-medium text-brand-700'
                        : 'text-slate-700 hover:bg-slate-50',
                    )
                  }
                >
                  <item.icon className="size-4 text-slate-400" aria-hidden="true" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="border-t border-slate-100 p-1.5">
            <button
              type="button"
              role="menuitem"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
              className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-slate-700 transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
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
      )}
    </div>
  );
}

const footerLink = 'text-sm text-slate-700 transition-colors hover:text-brand-700';

function FooterColumn({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <h2 className="text-base leading-tight font-semibold tracking-tight text-slate-900 lg:text-lg">
        {title}
      </h2>
      <ul className="mt-2.5 space-y-2.5 lg:mt-3 lg:space-y-3">{children}</ul>
    </div>
  );
}

/**
 * Full website footer (Home page only, all screen sizes): a light band with link columns (site, specialities, FAQs, contact)
 * and the newsletter sign-up with social links; then a white band with the hospital's name, an
 * accessibility note and the copyright.
 */
/** Inner website pages: one line with the copyright and the helpline. */
function SlimFooter() {
  const siteName = useSiteName();
  const { supportPhone } = useContacts();
  return (
    <footer className="border-t border-slate-200 bg-white">
      <Container className="flex flex-col items-center justify-between gap-1.5 py-4 text-center text-xs text-slate-500 sm:flex-row sm:text-left">
        <p>
          Copyright ©{new Date().getFullYear()} {siteName}. All rights reserved.
          <Link to="/privacy" className="ml-3 hover:text-brand-700">
            Privacy
          </Link>
          <Link to="/terms" className="ml-3 hover:text-brand-700">
            Terms
          </Link>
        </p>
        <p>
          Need help? Call{' '}
          <a href={`tel:${supportPhone}`} className="font-medium text-brand-700 hover:text-brand-800">
            {supportPhone}
          </a>
        </p>
      </Container>
    </footer>
  );
}

function SiteFooter() {
  const siteName = useSiteName();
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
        <Container className="grid grid-cols-2 gap-x-6 gap-y-6 pt-7 pb-5 lg:grid-cols-4 lg:gap-x-10 lg:gap-y-6 lg:pt-6 lg:pb-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.7fr)]">
          <FooterColumn title={siteName}>
            {siteNav.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className={footerLink}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/book-appointment" className={footerLink}>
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

          <FooterColumn title="FAQs" className="hidden sm:block">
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

          <div className="relative col-span-2 lg:col-span-4 xl:col-span-1">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 lg:text-xl">
              Good news for your inbox
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Sign up for our newsletter for health tips and offers.
            </p>
            <div className="mt-3 max-w-xl xl:max-w-none">
              <NewsletterForm />
            </div>
            <div className="mt-4 flex items-start justify-between gap-6">
              {socials.length > 0 && (
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-brand-600 lg:text-lg">
                    Follow {siteName}
                  </h2>
                  <ul className="mt-3 flex items-center gap-4 lg:gap-5">
                    {socials.map(({ url, label, Icon }) => (
                      <li key={label}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer noopener"
                          aria-label={`${siteName} on ${label}`}
                          className="text-slate-500 transition-colors hover:text-brand-700"
                        >
                          <Icon className="size-5 lg:size-6" />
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
        <Container className="pt-5 pb-4 lg:pt-4 lg:pb-3">
          <p className="text-base font-bold tracking-tight text-brand-700">{siteName}</p>
          <hr className="mt-2 border-slate-200" />
          <p className="mt-2.5 max-w-5xl text-xs leading-relaxed text-slate-600 lg:text-sm lg:text-slate-800">
            {siteName} works to make its website accessible to all, including people with disabilities. If you
            are having difficulty using this website, please call{' '}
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-xs font-semibold text-slate-900 lg:text-sm lg:font-bold">
              Copyright ©{year} {siteName}. All rights reserved.
            </p>
            <p className="flex gap-4 text-xs text-slate-600 lg:text-sm">
              <Link to="/privacy" className="hover:text-brand-700">
                Privacy policy
              </Link>
              <Link to="/terms" className="hover:text-brand-700">
                Terms of use
              </Link>
            </p>
          </div>
        </Container>
      </div>
    </footer>
  );
}
