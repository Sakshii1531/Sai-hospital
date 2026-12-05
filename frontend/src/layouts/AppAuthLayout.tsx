import { Globe, ShieldCheck, Stethoscope } from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { site } from '@/config/site';

/**
 * Sign-in and registration for the patient app: an app-style welcome screen (coloured header,
 * form on a sheet below). Phone-first; on larger screens it sits in a phone-width card.
 */
export function AppAuthLayout() {
  return (
    <div className="theme-site min-h-dvh bg-brand-600 sm:flex sm:items-center sm:justify-center sm:bg-slate-100 sm:p-6">
      <div className="flex min-h-dvh flex-col sm:min-h-0 sm:w-full sm:max-w-md sm:overflow-hidden sm:rounded-3xl sm:shadow-2xl">
        <header className="relative overflow-hidden bg-brand-600 px-6 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-14 text-white">
          <Stethoscope
            className="absolute -top-6 -right-8 size-44 text-white/10"
            strokeWidth={1.25}
            aria-hidden="true"
          />
          <span className="relative flex size-12 items-center justify-center rounded-2xl bg-white text-lg font-bold text-brand-700">
            {site.name.charAt(0)}
          </span>
          <p className="relative mt-5 text-sm text-brand-100">{site.name}</p>
          <p className="relative mt-1 text-2xl font-semibold tracking-tight">Your care, in your pocket</p>
        </header>

        <main className="-mt-6 flex-1 rounded-t-3xl bg-white px-6 pt-7 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
          <Outlet />
          <div className="mt-8 space-y-3 border-t border-slate-100 pt-5 text-center text-sm">
            <p className="flex items-center justify-center gap-1.5 text-slate-500">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Your medical information is private and secure.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:text-brand-800"
            >
              <Globe className="size-4" aria-hidden="true" />
              Visit the hospital website
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}
