import { Lock, Phone } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { useContacts, useSiteName } from '@/features/settings';

import { Logo } from './SiteLayout';

/**
 * Checkout (/pay/…): a focused page, without the website menu, branch picker or the app's tab bar,
 * so nothing pulls the patient away while their time is held. The logo still leads home, and the
 * helpline is at hand.
 */
export function CheckoutLayout() {
  const { pathname } = useLocation();
  const siteName = useSiteName();
  const { supportPhone } = useContacts();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="theme-site flex min-h-dvh flex-col bg-brand-50/50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-4 text-sm">
            <a
              href={`tel:${supportPhone}`}
              className="hidden items-center gap-1.5 text-slate-600 hover:text-brand-700 sm:inline-flex"
            >
              <Phone className="size-4" aria-hidden="true" />
              Help: <span className="font-medium text-slate-900">{supportPhone}</span>
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200/70">
              <Lock className="size-3.5" aria-hidden="true" />
              Secure checkout
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>

      <footer className="pb-[env(safe-area-inset-bottom)] text-xs text-slate-500">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-4">
          <span>
            ©{new Date().getFullYear()} {siteName}
          </span>
          <Link to="/privacy" className="hover:text-brand-700">
            Privacy
          </Link>
          <Link to="/terms" className="hover:text-brand-700">
            Terms
          </Link>
          <a href={`tel:${supportPhone}`} className="hover:text-brand-700 sm:hidden">
            Help: {supportPhone}
          </a>
        </div>
      </footer>
    </div>
  );
}
