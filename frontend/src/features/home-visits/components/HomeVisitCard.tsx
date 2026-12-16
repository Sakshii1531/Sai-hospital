import { ChevronRight, House, MapPin } from 'lucide-react';
import { Link } from 'react-router';

import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import type { HomeVisit } from '../api';
import { HomeVisitStatusBadge } from '../status';

/** One home visit in a list: who, when, where, and where it stands. */
export function HomeVisitCard({ visit: v, to }: { visit: HomeVisit; to: string }) {
  return (
    <Link
      to={to}
      className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <House className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-slate-900">{v.doctor.name}</p>
          <HomeVisitStatusBadge visit={v} />
        </div>
        <p className="text-sm text-slate-700">
          {formatDate(v.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
          {formatTimeOfDay(v.time)}
          {v.forMember && <span className="text-slate-500"> · for {v.forMember.name}</span>}
        </p>
        <p className="flex items-center gap-1 truncate text-xs text-slate-500">
          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{v.fullAddress}</span>
        </p>
        <p className="text-xs text-slate-500">
          {v.visitNo} · {formatCurrency(v.pricing.total)}
        </p>
      </div>
      <ChevronRight
        className="mt-2 size-4 shrink-0 text-slate-400 group-hover:text-brand-600"
        aria-hidden="true"
      />
    </Link>
  );
}
