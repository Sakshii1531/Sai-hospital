import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import { formatMoment } from '@/lib/format';

// The building blocks of a "details" window: shared by the admin's and the front desk's.

export function Fact({
  icon: Icon,
  label,
  note,
  children,
}: {
  icon: LucideIcon;
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon className="size-3.5 text-brand-600" aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-1 font-semibold text-slate-900">
        {children}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </dd>
    </div>
  );
}

export function Note({
  icon: Icon,
  tone = 'amber',
  children,
}: {
  icon: LucideIcon;
  tone?: 'amber' | 'red';
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-lg px-3.5 py-2.5',
        tone === 'red' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

export function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        {aside}
      </div>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

export function Row({
  icon: Icon,
  label,
  note,
  children,
}: {
  icon: LucideIcon;
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{label}</p>
        <div className="font-medium break-words text-slate-900">{children}</div>
        {note && <p className="text-xs text-slate-500">{note}</p>}
      </div>
    </div>
  );
}

export interface TimelineStep {
  icon: LucideIcon;
  title: string;
  /** When it happened (ISO). */
  at: string;
}

/** What happened, oldest first; steps that didn't happen are left out. */
export function Timeline({ steps }: { steps: Array<TimelineStep | undefined | '' | false> }) {
  const shown = steps
    .filter((step) => typeof step === 'object')
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  return (
    <ol>
      {shown.map(({ icon: Icon, title, at }, i) => (
        <li key={title} className="relative flex gap-3 pb-4 last:pb-0">
          {i < shown.length - 1 && (
            <span aria-hidden="true" className="absolute top-7 bottom-0 left-3.5 w-px bg-slate-200" />
          )}
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-medium text-slate-900">{title}</p>
            <p className="text-xs text-slate-500">{formatMoment(at)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
