import { CalendarCheck2, CalendarPlus, House } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles, PageHeader, SegmentedTabs } from '@/components/ui';
import { useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { ReviewAction } from '@/features/reviews';

import { useMyHomeVisits } from '../api';
import { HomeVisitCard } from '../components/HomeVisitCard';

const TABS = [
  { value: 'upcoming', label: 'Upcoming', icon: CalendarPlus },
  { value: 'past', label: 'Past', icon: CalendarCheck2 },
] as const;
type Tab = (typeof TABS)[number]['value'];

const BOOK = '/book-appointment?type=home';

/** The patient's doctor home visits: what is coming (and where the doctor is), and what is over. */
export function MyHomeVisitsPage() {
  const { get, set, page } = useListParams();
  const tab: Tab = get('tab') === 'past' ? 'past' : 'upcoming';
  const query = useMyHomeVisits({ page, limit: 10, scope: tab });
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Doctor home visits"
        description="A doctor at your door: follow the visit, your code, and the bill."
        actions={
          <Link to={BOOK} className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book a home visit
          </Link>
        }
      />
      <SegmentedTabs
        label="Home visits"
        tabs={TABS}
        value={tab}
        onChange={(value) => set({ tab: value === 'upcoming' ? undefined : value })}
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <House className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">
              {tab === 'upcoming' ? 'No upcoming home visits' : 'No past home visits'}
            </p>
            {tab === 'upcoming' && (
              <Link to={BOOK} className={buttonStyles()}>
                <CalendarPlus className="size-4" aria-hidden="true" />
                Book a home visit
              </Link>
            )}
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {items.map((v) => (
                <div key={v.id}>
                  <HomeVisitCard visit={v} to={`/my-home-visits/${v.id}`} />
                  {v.status === 'completed' && (
                    <ReviewAction
                      variant="below"
                      kind="appointment"
                      bookingId={v.appointmentId}
                      about={v.doctor.name}
                      completedAt={v.completedAt}
                      earlier={v.feedback}
                    />
                  )}
                </div>
              ))}
            </div>
            <Pagination meta={meta} onPageChange={(p) => set({ page: p })} />
          </div>
        )}
      </QueryState>
    </div>
  );
}
