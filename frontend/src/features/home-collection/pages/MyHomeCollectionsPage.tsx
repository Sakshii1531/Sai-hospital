import { CalendarDays, ChevronRight, Hash, House, Plus } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles, PageHeader } from '@/components/ui';
import { ForMemberTag } from '@/features/family';
import { useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import { ReviewAction } from '@/features/reviews';

import { useMyHomeCollections } from '../api';
import { BookingStatusBadge, HcPaymentBadge } from '../components/parts';
import { formatSlot } from '../status';

const VIEWS = [
  { value: 'active', label: 'Upcoming & in progress' },
  { value: 'past', label: 'Past' },
] as const;

/** Patient: their home collection bookings, current and past. */
export function MyHomeCollectionsPage() {
  const { page, get, set } = useListParams();
  const view = get('view') === 'past' ? 'past' : 'active';
  const query = useMyHomeCollections({ page, limit: 10, view });

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="My home collections"
        description="Sample collections at home: status, technician, payment and reports."
        actions={
          <Link to="/home-collection/book" className={buttonStyles()}>
            <Plus className="size-4" aria-hidden="true" />
            Book collection
          </Link>
        }
      />
      <div className="flex gap-2" role="tablist">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            role="tab"
            aria-selected={view === v.value}
            onClick={() => set({ view: v.value === 'active' ? undefined : v.value })}
            className={cn(
              'h-8 rounded-full border px-3.5 text-sm font-medium',
              view === v.value
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-slate-200 bg-white text-slate-700',
            )}
          >
            {v.label}
          </button>
        ))}
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <House className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">
              {view === 'active' ? 'No upcoming collections' : 'No past collections'}
            </p>
            <p className="text-sm text-slate-500">Get your tests done without leaving home.</p>
            <Link to="/home-collection/book" className={buttonStyles()}>
              Book home collection
            </Link>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {items.map((b) => (
                <li key={b.id}>
                  <Link
                    to={`/my-home-collections/${b.id}`}
                    className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                      <House className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {b.items.length} test{b.items.length === 1 ? '' : 's'} ·{' '}
                          {formatCurrency(b.pricing.total)}
                        </span>
                        <BookingStatusBadge status={b.status} patient />
                        <HcPaymentBadge booking={b} />
                      </span>
                      {b.forMember && <ForMemberTag member={b.forMember} />}
                      <span className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Hash className="size-3.5" aria-hidden="true" />
                          {b.bookingNo}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="size-3.5" aria-hidden="true" />
                          {formatDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
                          {formatSlot(b.slot)}
                        </span>
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {b.items.map((i) => i.name).join(', ')}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 self-center text-slate-400" aria-hidden="true" />
                  </Link>
                  {b.status === 'completed' && (
                    <ReviewAction
                      variant="below"
                      kind="home_collection"
                      bookingId={b.id}
                      about={b.items.map((i) => i.name).join(', ')}
                      completedAt={b.completedAt}
                    />
                  )}
                </li>
              ))}
            </ul>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="bookings" />
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
