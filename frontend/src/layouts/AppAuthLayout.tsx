import { CalendarCheck, FileText, Globe, Receipt, ShieldCheck, Stethoscope } from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { BrandMark, useSiteLogo, useSiteName } from '@/features/settings';

import { BackButton } from './BackButton';

const highlights = [
  { icon: CalendarCheck, label: 'Appointments', text: 'Book and manage visits with your doctor' },
  { icon: FileText, label: 'Reports', text: 'Lab and scan results as soon as they are ready' },
  { icon: Receipt, label: 'Bills', text: 'See and settle your hospital bills' },
];

/**
 * Sign-in and registration for the patient app: an app-style welcome screen (coloured header,
 * form on a sheet below). Phone-first; on tablets it sits in a phone-width card, and on desktops
 * it becomes a two-panel card (brand panel on the left, form on the right).
 */
export function AppAuthLayout() {
  const siteName = useSiteName();
  const logo = useSiteLogo();
  return (
    <div className="theme-site relative min-h-dvh bg-gradient-to-b from-brand-50 via-slate-50 to-slate-100 sm:flex sm:items-center sm:justify-center sm:overflow-hidden sm:bg-slate-100 sm:p-6">
      {/* Soft backdrop on larger screens */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden sm:block">
        <div className="absolute -top-32 -left-32 size-96 rounded-full bg-brand-200/40 blur-3xl" />
        <div className="absolute -right-24 -bottom-40 size-[28rem] rounded-full bg-brand-300/30 blur-3xl" />
      </div>

      <div className="relative flex min-h-dvh flex-col sm:min-h-0 sm:w-full sm:max-w-md sm:overflow-hidden sm:rounded-[2rem] sm:bg-white sm:shadow-2xl sm:shadow-brand-800/10 sm:ring-1 sm:ring-slate-900/5 lg:grid lg:max-w-5xl lg:grid-cols-[1.05fr_1fr]">
        <header className="relative hidden overflow-hidden bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-6 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-12 text-white lg:flex lg:flex-col lg:px-10 lg:pt-10 lg:pb-10">
          {/* Decorative shapes */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -top-20 -right-16 size-64 rounded-full bg-white/10" />
            <div className="absolute top-24 -right-24 size-56 rounded-full border border-white/15" />
            <div className="absolute -bottom-24 -left-16 size-60 rounded-full bg-brand-800/25 blur-2xl" />
            <Stethoscope
              className="absolute top-6 right-4 size-36 rotate-12 text-white/10 lg:top-auto lg:right-6 lg:bottom-6 lg:size-48"
              strokeWidth={1.1}
            />
          </div>

          {/* Phones: back, logo and name on one row so the whole form fits on one screen. */}
          <div className="relative flex items-center gap-3 lg:block">
            <BackButton
              fallback="/"
              light
              className="ml-0 bg-white/15 ring-1 ring-white/20 backdrop-blur-sm lg:-ml-2 lg:bg-transparent lg:ring-0"
            />
            <div className="flex items-center gap-3 lg:mt-10">
              <BrandMark
                className="flex size-10 items-center justify-center rounded-xl bg-white font-bold text-brand-700 shadow-lg ring-4 shadow-brand-800/20 ring-white/20 lg:size-12 lg:rounded-2xl lg:text-lg"
                logoClassName="h-10 lg:h-12"
                onDark
              />
              <div>
                {!logo && <p className="text-sm font-semibold">{siteName}</p>}
                <p className="text-xs text-brand-100">Patient account</p>
              </div>
            </div>
          </div>

          <p className="relative mt-5 text-2xl leading-tight font-bold tracking-tight lg:mt-10 lg:text-4xl lg:font-semibold">
            Your care, <br className="hidden lg:block" />
            <span className="text-brand-100">in your pocket.</span>
          </p>

          {/* Desktop: feature list */}
          <ul className="relative mt-10 hidden space-y-5 lg:block">
            {highlights.map(({ icon: Icon, label, text }) => (
              <li key={label} className="flex items-start gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-medium">{label}</p>
                  <p className="text-sm text-brand-100">{text}</p>
                </div>
              </li>
            ))}
          </ul>

          <p className="relative mt-auto hidden items-center gap-2 pt-10 text-sm text-brand-100 lg:flex">
            <ShieldCheck className="size-4" aria-hidden="true" />
            Your medical information is private and secure.
          </p>
        </header>

        <main className="relative z-10 flex flex-1 flex-col px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:bg-white sm:px-8 sm:pt-6 lg:mt-0 lg:justify-center lg:rounded-none lg:px-12 lg:py-12 lg:shadow-none">
          <div className="mx-auto flex w-full max-w-sm flex-1 flex-col sm:flex-none">
            {/* Phones and tablets have no brand panel: just a way back above the form. */}
            <BackButton fallback="/" className="mb-3 ml-0 text-slate-800 sm:-ml-2 lg:hidden" />
            {/* Phones: the form sits in a card, centred on the screen. */}
            <div className="my-auto rounded-3xl bg-white px-5 py-6 shadow-xl ring-1 shadow-brand-900/5 ring-slate-200/70 sm:my-0 sm:rounded-none sm:p-0 sm:shadow-none sm:ring-0">
              <Outlet />
              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-center text-xs lg:mt-8 lg:pt-5 lg:text-sm">
                <p className="flex items-center justify-center gap-1.5 text-slate-500 lg:hidden">
                  <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
                  Your medical information is private and secure.
                </p>
                <Link
                  to="/"
                  className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-800 lg:inline-flex"
                >
                  <Globe className="size-4" aria-hidden="true" />
                  Visit the hospital website
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
