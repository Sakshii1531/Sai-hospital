import { Clock, Mail, Phone, Siren } from 'lucide-react';

import { useContacts } from '@/features/settings';

/** Support phone (set in Admin › Settings), hours and email, plus the emergency line. */
export function CallSupport() {
  const { supportPhone, supportHours, supportEmail, emergencyPhone } = useContacts();
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 p-4">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Patient support</p>
        <p className="mt-1 text-xl font-semibold text-slate-900">{supportPhone}</p>
        {supportHours && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
            <Clock className="size-4" aria-hidden="true" />
            {supportHours}
          </p>
        )}
        <a
          href={`tel:${supportPhone}`}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700"
        >
          <Phone className="size-4" aria-hidden="true" />
          Call now
        </a>
        {supportEmail && (
          <a
            href={`mailto:${supportEmail}`}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Mail className="size-4" aria-hidden="true" />
            {supportEmail}
          </a>
        )}
      </div>
      <a
        href={`tel:${emergencyPhone}`}
        className="flex items-center gap-3 rounded-xl bg-red-50 p-3 text-red-800 ring-1 ring-red-100 hover:bg-red-100/70"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
          <Siren className="size-5" aria-hidden="true" />
        </span>
        <span>
          <span className="block text-xs font-medium text-red-700">Medical emergency · 24×7</span>
          <span className="block font-semibold">{emergencyPhone}</span>
        </span>
      </a>
    </div>
  );
}
