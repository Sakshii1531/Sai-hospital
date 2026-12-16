import { BriefcaseMedical, Building2, ChevronRight, FileText, Video } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/lib/format';
import type { PrescriptionListItem } from '@/types/api';

import { useMyPrescriptions } from '../api';

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

const pathOf = (p: PrescriptionListItem) =>
  p.mode === 'video' ? `/my-consultations/${p.consultationId}` : `/my-appointments/${p.appointmentId}`;

/** Every prescription of the patient and their family, from hospital visits and video consultations. */
export function PrescriptionList() {
  const { page, set } = useListParams();
  const query = useMyPrescriptions({ page, limit: 10 });
  return (
    <QueryState
      query={query}
      isEmpty={(d) => d.items.length === 0}
      empty={
        <EmptyState
          title="No prescriptions yet"
          description="Prescriptions from your hospital visits and video consultations appear here."
        />
      }
    >
      {({ items, meta }) => (
        <div className="space-y-3">
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {items.map((p) => {
              const Mode =
                p.mode === 'video' ? Video : p.mode === 'home_visit' ? BriefcaseMedical : Building2;
              return (
                <li key={p.id}>
                  <Link to={pathOf(p)} className="flex items-center gap-3.5 px-4 py-3.5 hover:bg-slate-50">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <FileText className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate font-medium text-slate-900">{p.diagnosis}</p>
                      <p className="truncate text-sm text-slate-600">
                        {p.doctor.name} ·{' '}
                        {formatDate(p.consultedAt, { day: 'numeric', month: 'short', year: 'numeric' })}
                        {p.forMember && ` · for ${p.forMember.name}`}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                        <Mode className="size-3.5 shrink-0" aria-hidden="true" />
                        {p.mode === 'video'
                          ? 'Video consultation'
                          : p.mode === 'home_visit'
                            ? `Home visit · ${p.branch.name}`
                            : p.branch.name}{' '}
                        · {count(p.medicines.length, 'medicine')} · {count(p.tests.length, 'test')}
                      </p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-slate-300" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {meta.totalPages > 1 && (
            <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="prescriptions" />
          )}
        </div>
      )}
    </QueryState>
  );
}
