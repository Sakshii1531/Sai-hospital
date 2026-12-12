import { CalendarPlus, FileText, History, Video } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles, PageHeader } from '@/components/ui';
import { useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';

import { useMyConsultations, useMyPrescriptions } from '../api';
import { ConsultationCard } from '../components/ConsultationCard';

const TABS = [
  { value: 'upcoming', label: 'Upcoming', icon: CalendarPlus },
  { value: 'past', label: 'Past', icon: History },
  { value: 'prescriptions', label: 'Prescriptions', icon: FileText },
] as const;
type Tab = (typeof TABS)[number]['value'];

const emptyBox = (text: string, cta?: boolean) => (
  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
      <Video className="size-6" aria-hidden="true" />
    </span>
    <p className="font-medium text-slate-800">{text}</p>
    {cta && (
      <Link to="/book-appointment?type=online" className={buttonStyles()}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        Book a video consultation
      </Link>
    )}
  </div>
);

/** The patient's online consultations, and the prescriptions from them (their history). */
export function MyConsultationsPage() {
  const { get, set } = useListParams();
  const raw = get('tab');
  const tab: Tab = raw === 'past' || raw === 'prescriptions' ? raw : 'upcoming';

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Video consultations"
        description="Online consultations with our doctors, and your prescriptions."
        actions={
          <Link to="/book-appointment?type=online" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book new
          </Link>
        }
      />
      <div role="tablist" aria-label="Consultations" className="grid grid-cols-3 rounded-lg bg-slate-200/60 p-1 sm:inline-grid sm:w-[26rem]">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={tab === t.value}
            onClick={() => set({ tab: t.value === 'upcoming' ? undefined : t.value })}
            className={cn(
              'flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
              tab === t.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            <t.icon className="size-4" aria-hidden="true" />
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'prescriptions' ? <PrescriptionList /> : <ConsultationList scope={tab} />}
    </div>
  );
}

function ConsultationList({ scope }: { scope: 'upcoming' | 'past' }) {
  const { page, set } = useListParams();
  const query = useMyConsultations({ page, limit: 10, scope });
  return (
    <QueryState
      query={query}
      isEmpty={(d) => d.items.length === 0}
      empty={emptyBox(scope === 'upcoming' ? 'No upcoming video consultations' : 'No past video consultations', scope === 'upcoming')}
    >
      {({ items, meta }) => (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {items.map((c) => (
              <ConsultationCard key={c.id} consultation={c} to={`/my-consultations/${c.id}`} />
            ))}
          </div>
          <Pagination meta={meta} onPageChange={(p) => set({ page: p })} />
        </div>
      )}
    </QueryState>
  );
}

function PrescriptionList() {
  const { page, set } = useListParams();
  const query = useMyPrescriptions({ page, limit: 10 });
  return (
    <QueryState query={query} isEmpty={(d) => d.items.length === 0} empty={emptyBox('No prescriptions yet')}>
      {({ items, meta }) => (
        <div className="space-y-3">
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {items.map((p) => (
              <li key={p.id}>
                <Link to={`/my-consultations/${p.consultationId}`} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
                  <FileText className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">{p.diagnosis}</p>
                    <p className="text-sm text-slate-600">
                      {p.doctor.name} · {formatDate(p.consultedAt, { day: 'numeric', month: 'short', year: 'numeric' })} · {p.patientName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.medicines.length} medicine{p.medicines.length === 1 ? '' : 's'} · {p.tests.length} test
                      {p.tests.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination meta={meta} onPageChange={(p) => set({ page: p })} />
        </div>
      )}
    </QueryState>
  );
}
