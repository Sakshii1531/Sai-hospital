import { CalendarDays, FlaskConical, Receipt, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { Outlet } from 'react-router';

import { Card } from '@/components/ui';
import { BrandMark, useSiteLogo, useSiteName } from '@/features/settings';

const HIGHLIGHTS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: CalendarDays, title: 'Appointments & live queue', text: 'Bookings and the front-desk queue.' },
  { icon: FlaskConical, title: 'Lab orders', text: 'Test orders and patient reports.' },
  { icon: Receipt, title: 'Payments & reports', text: 'Receipts and reports with CSV export.' },
  { icon: Users, title: 'Patients & doctors', text: 'Patients, members, doctors and user accounts.' },
];

function Brand({ siteName, light = false }: { siteName: string; light?: boolean }) {
  const logo = useSiteLogo();
  return (
    <div className="flex items-center gap-3">
      <BrandMark
        className={
          light
            ? 'flex size-11 items-center justify-center rounded-xl bg-white/15 text-lg font-bold text-white ring-1 ring-white/25'
            : 'flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-lg font-bold text-white shadow-md shadow-brand-700/25'
        }
        logoClassName="h-11"
        onDark={light}
      />
      <div className="leading-tight">
        {!logo && (
          <p className={light ? 'font-semibold text-white' : 'font-semibold text-slate-900'}>{siteName}</p>
        )}
        <p className={light ? 'text-sm text-brand-100' : 'text-sm text-slate-500'}>Admin console</p>
      </div>
    </div>
  );
}

/** Sign-in page of the admin console. (Patients sign in through the patient app's AppAuthLayout.) */
export function AuthLayout() {
  const siteName = useSiteName();
  return (
    <main className="flex min-h-dvh bg-slate-50">
      {/* Brand panel (large screens): what the console is for. */}
      <aside className="relative hidden w-[46%] max-w-2xl flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-800 p-12 text-white lg:flex xl:p-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 -right-24 size-80 rounded-full bg-white/10" />
          <div className="absolute top-40 -right-36 size-96 rounded-full border border-white/15" />
          <div className="absolute -bottom-32 -left-20 size-96 rounded-full bg-black/10" />
        </div>

        <div className="relative">
          <Brand siteName={siteName} light />
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-bold tracking-tight">
            Run your hospital from one place.
          </h2>
          <p className="mt-3 text-lg text-brand-100">
            Everything the front desk and administrators need, in a single console.
          </p>
          <ul className="mt-10 space-y-5">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-brand-100">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-sm text-brand-200">
          © {new Date().getFullYear()} {siteName}
        </p>
      </aside>

      {/* Sign-in form. */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,var(--color-brand-100),transparent_70%)] lg:hidden"
        />
        <div className="relative w-full max-w-md">
          <div className="mb-6 flex justify-center lg:hidden">
            <Brand siteName={siteName} />
          </div>
          <Card className="rounded-2xl border-slate-200/70 p-6 shadow-xl shadow-slate-900/5 sm:p-8">
            <Outlet />
          </Card>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
            <ShieldCheck className="size-3.5 text-brand-600" aria-hidden="true" />
            Restricted area. Only authorised hospital staff may sign in.
          </p>
        </div>
      </div>
    </main>
  );
}
