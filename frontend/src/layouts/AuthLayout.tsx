import {
  ArrowLeft,
  CalendarCheck,
  FileText,
  Receipt,
  ShieldCheck,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { Link, Outlet } from 'react-router';

import { Card } from '@/components/ui';
import { site } from '@/config/site';

const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: CalendarCheck, title: 'Book in a minute', text: 'Pick a specialist and a time that suits you.' },
  { icon: FileText, title: 'Reports online', text: 'Track lab tests and download reports.' },
  { icon: Receipt, title: 'Bills in one place', text: 'Pay online and keep every receipt.' },
];

function Logo({ subtitle, light = false }: { subtitle?: string; light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={
          light
            ? 'flex size-9 items-center justify-center rounded-lg bg-white/15 text-sm font-bold text-white ring-1 ring-white/25'
            : 'flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white'
        }
      >
        {site.name.charAt(0)}
      </span>
      <div className="leading-tight">
        <p className={light ? 'text-sm font-semibold text-white' : 'text-sm font-semibold text-slate-900'}>
          {site.name}
        </p>
        {subtitle && (
          <p className={light ? 'text-xs text-brand-100' : 'text-xs text-slate-500'}>{subtitle}</p>
        )}
      </div>
    </div>
  );
}

/** Sign-in pages. Patients get a split screen on desktop; the admin console a plain card. */
export function AuthLayout({ variant = 'patient' }: { variant?: 'patient' | 'admin' }) {
  if (variant === 'admin') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-sm">
          <div className="mb-5 flex justify-center">
            <Logo subtitle="Admin console" />
          </div>
          <Card className="shadow-sm">
            <Outlet />
          </Card>
        </div>
      </main>
    );
  }

  return (
    <div className="theme-site flex min-h-dvh bg-white lg:bg-brand-50/50">
      <aside className="relative hidden w-[44%] max-w-xl overflow-hidden bg-gradient-to-br from-brand-600 to-brand-800 p-10 text-white lg:flex lg:flex-col">
        <Stethoscope
          className="absolute -right-16 -bottom-16 size-96 text-white/[0.07]"
          strokeWidth={1}
          aria-hidden="true"
        />
        <Logo light />
        <div className="relative my-auto max-w-md">
          <h2 className="text-3xl leading-tight font-semibold tracking-tight">
            Your care at {site.name}, online
          </h2>
          <p className="mt-3 text-brand-100">
            Book visits, follow your lab tests and keep every bill and report together, on any device.
          </p>
          <ul className="mt-8 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-brand-100">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex items-center gap-2 text-sm text-brand-100">
          <ShieldCheck className="size-4" aria-hidden="true" />
          Your medical information is private and secure.
        </p>
      </aside>

      <main className="flex flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-8 sm:px-8">
        <div className="flex items-center justify-between gap-4 sm:mx-auto sm:w-full sm:max-w-md lg:max-w-none">
          <div className="lg:hidden">
            <Logo />
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700 lg:ml-auto"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to website
          </Link>
        </div>
        <div className="mt-10 w-full sm:mx-auto sm:max-w-md lg:my-auto">
          <div className="lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:p-8 lg:shadow-sm">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
}
