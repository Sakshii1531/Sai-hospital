import { CalendarCheck2, CalendarPlus, CalendarX2, FileText, Video } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles, PageHeader, SegmentedTabs } from '@/components/ui';
import { useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { ReviewAction } from '@/features/reviews';

import { useMyConsultations } from '../api';
import { ConsultationCard } from '../components/ConsultationCard';
import { PrescriptionList } from '../components/PrescriptionList';

const TABS = [
  { value: 'upcoming', label: 'Upcoming', icon: CalendarPlus },
  { value: 'completed', label: 'Completed', icon: CalendarCheck2 },
  { value: 'cancelled', label: 'Cancelled & missed', icon: CalendarX2 },
  { value: 'prescriptions', label: 'Prescriptions', icon: FileText },
] as const;
type Tab = (typeof TABS)[number]['value'];

const EMPTY = {
  upcoming: 'No upcoming video consultations',
  completed: 'No completed video consultations yet',
  cancelled: 'No cancelled or missed video consultations',
};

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
  // Older links use "past", for what is now split in two.
  const tab: Tab = raw === 'past' ? 'completed' : (TABS.find((t) => t.value === raw)?.value ?? 'upcoming');

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Video consultations"
        description="Online consultations with our doctors, and all your prescriptions."
        actions={
          <Link to="/book-appointment?type=online" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book new
          </Link>
        }
      />
      <SegmentedTabs
        label="Consultations"
        tabs={TABS}
        value={tab}
        onChange={(value) => set({ tab: value === 'upcoming' ? undefined : value })}
      />
      {tab === 'prescriptions' ? <PrescriptionList /> : <ConsultationList scope={tab} />}
    </div>
  );
}

function ConsultationList({ scope }: { scope: Exclude<Tab, 'prescriptions'> }) {
  const { page, set } = useListParams();
  const query = useMyConsultations({ page, limit: 10, scope });
  return (
    <QueryState
      query={query}
      isEmpty={(d) => d.items.length === 0}
      empty={emptyBox(EMPTY[scope], scope === 'upcoming')}
    >
      {({ items, meta }) => (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {items.map((c) => (
              <div key={c.id}>
                <ConsultationCard consultation={c} to={`/my-consultations/${c.id}`} />
                {c.status === 'completed' && (
                  <ReviewAction
                    variant="below"
                    kind="appointment"
                    bookingId={c.appointment.id}
                    about={c.doctor.name}
                    completedAt={c.completedAt}
                    earlier={c.appointment.feedback}
                  />
                )}
              </div>
            ))}
          </div>
          <Pagination meta={meta} onPageChange={(p) => set({ page: p })} />
        </div>
      )}
    </QueryState>
  );
}
