import { ChevronRight, Video } from 'lucide-react';
import { Link } from 'react-router';

import { formatDate } from '@/lib/format';
import type { Consultation } from '@/types/api';

import { refundLabel } from '../status';
import { ConsultationStatusBadge } from './ConsultationStatusBadge';

/** One consultation in a list; the whole card opens it. */
export function ConsultationCard({ consultation: c, to }: { consultation: Consultation; to: string }) {
  const refund = refundLabel(c.refund);
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Video className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-slate-900">{c.patient ? c.patient.name : c.doctor.name}</p>
        <p className="truncate text-sm text-slate-600">
          {formatDate(c.startsAt, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          {c.patient && ` · ${c.doctor.name}`}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <ConsultationStatusBadge status={c.status} />
          {c.canJoin && <span className="text-xs font-medium text-emerald-700">Ready to join</span>}
          {refund && <span className="text-xs text-slate-500">{refund}</span>}
        </div>
      </div>
      <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
    </Link>
  );
}
