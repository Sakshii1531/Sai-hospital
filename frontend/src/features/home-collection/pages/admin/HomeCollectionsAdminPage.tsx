import { Check, ChevronRight, Eye, Settings, Undo2, UserCog } from 'lucide-react';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Button, buttonStyles, DatePicker, PageHeader } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { useBranchOptions } from '@/features/branches';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';

import {
  useApproveBooking,
  useHomeCollections,
  useHomeCollectionSummary,
  type AttentionFilter,
  type HomeCollection,
} from '../../api';
import { BookingStatusBadge, HcPaymentBadge } from '../../components/parts';
import { ADMIN_STEPS, nextStep } from '../../next-step';
import { ATTENTION, BOOKING_STATUS_OPTIONS, formatSlot, PAYMENT_STATUS_OPTIONS } from '../../status';

/** Steps 1 and 2 filter the list; steps 3 and 4 have their own place to go. */
const STEP_FILTER: Partial<Record<number, AttentionFilter>> = { 1: 'needs_approval', 2: 'unassigned' };
/** Things that went wrong, shown only when there are some. */
const PROBLEMS = (Object.keys(ATTENTION) as AttentionFilter[]).filter(
  (k) => k !== 'needs_approval' && k !== 'unassigned',
);

/** The button that does (or opens) the booking's next step. */
function NextStepCell({ booking }: { booking: HomeCollection }) {
  const approve = useApproveBooking();
  const next = nextStep(booking);
  if (!next.action) return <span className="text-xs text-slate-500">{next.hint}</span>;
  if (next.action === 'approve') {
    return (
      <div className="space-y-1">
        <Button size="sm" isLoading={approve.isPending} onClick={() => approve.mutate(booking.id)}>
          <Check className="size-4" aria-hidden="true" />
          Approve
        </Button>
        {approve.isError && <p className="text-xs text-red-700">{getErrorMessage(approve.error)}</p>}
      </div>
    );
  }
  return (
    <Link
      to={`/admin/home-collections/${booking.id}${next.action === 'assign' ? '?do=assign' : ''}`}
      className={buttonStyles({ size: 'sm', variant: next.action === 'assign' ? 'primary' : 'secondary' })}
    >
      {next.label}
      <ChevronRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

const columns: Column<HomeCollection>[] = [
  {
    header: 'Booking',
    cell: (b) => (
      <Link to={`/admin/home-collections/${b.id}`} className="font-medium text-brand-700 hover:underline">
        {b.bookingNo}
      </Link>
    ),
  },
  {
    header: 'Patient',
    cell: (b) => (
      <div>
        <p className="font-medium text-slate-900">{b.patientDetails.name}</p>
        <p className="text-xs text-slate-500">{b.patientDetails.phone}</p>
      </div>
    ),
  },
  {
    header: 'When',
    cell: (b) => (
      <div>
        <p>{formatDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
        <p className="text-xs text-slate-500">{formatSlot(b.slot)}</p>
      </div>
    ),
  },
  { header: 'Area', cell: (b) => <span>{b.area}</span> },
  {
    header: 'Technician',
    cell: (b) =>
      b.technician ? (
        <span className={cn(b.isLate && 'font-medium text-red-700')}>
          {b.technician.name}
          {b.isLate && ' · late'}
        </span>
      ) : (
        <span className="text-slate-400">—</span>
      ),
  },
  { header: 'Status', cell: (b) => <BookingStatusBadge status={b.status} /> },
  {
    header: 'Payment',
    cell: (b) => (
      <div className="space-y-0.5">
        <HcPaymentBadge booking={b} />
        <p className="text-xs text-slate-500 tabular-nums">{formatCurrency(b.pricing.total)}</p>
      </div>
    ),
  },
  {
    header: 'Actions',
    cell: (b) => (
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={`/admin/home-collections/${b.id}`}
          className={buttonStyles({ size: 'sm', variant: 'secondary' })}
          aria-label={`View booking ${b.bookingNo}`}
        >
          <Eye className="size-4" aria-hidden="true" />
          View
        </Link>
        <NextStepCell booking={b} />
      </div>
    ),
  },
];

/** Admin: every home collection, with shortcuts to what needs attention. */
export function HomeCollectionsAdminPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const summary = useHomeCollectionSummary();
  const attention = orUndefined(get('attention')) as AttentionFilter | undefined;
  const query = useHomeCollections({
    page,
    limit: 20,
    status: orUndefined(get('status')) as HomeCollection['status'] | undefined,
    paymentStatus: orUndefined(get('paymentStatus')) as HomeCollection['paymentStatus'] | undefined,
    branchId: orUndefined(get('branchId')),
    date: orUndefined(get('date')),
    search: orUndefined(get('search')),
    attention,
  });

  const counts = summary.data?.attention ?? {};

  return (
    <div className="space-y-4">
      <PageHeader
        title="Home sample collection"
        description={
          summary.data
            ? `${summary.data.today} collection${summary.data.today === 1 ? '' : 's'} today`
            : undefined
        }
        actions={
          <div className="filter-bar flex flex-wrap gap-2">
            <Link to="/admin/home-collections/technicians" className={buttonStyles({ variant: 'secondary' })}>
              <UserCog className="size-4" aria-hidden="true" />
              Technicians
            </Link>
            <Link to="/admin/home-collections/refunds" className={buttonStyles({ variant: 'secondary' })}>
              <Undo2 className="size-4" aria-hidden="true" />
              Refunds
            </Link>
            <Link to="/admin/home-collections/settings" className={buttonStyles({ variant: 'secondary' })}>
              <Settings className="size-4" aria-hidden="true" />
              Settings
            </Link>
          </div>
        }
      />

      <ol
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="How a home collection works"
      >
        {ADMIN_STEPS.map(({ step, title, text }) => {
          const filter = STEP_FILTER[step];
          const n = filter ? (counts[filter] ?? 0) : 0;
          const active = filter !== undefined && attention === filter;
          const body = (
            <>
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                  active ? 'bg-white text-brand-700' : 'bg-brand-50 text-brand-700',
                )}
              >
                {step}
              </span>
              <span className="min-w-0 text-left">
                <span className="flex items-center gap-2 font-medium">
                  {title}
                  {filter && n > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 text-xs tabular-nums',
                        active ? 'bg-white/20' : 'bg-amber-200 text-amber-900',
                      )}
                    >
                      {n} waiting
                    </span>
                  )}
                </span>
                <span className={cn('block text-xs', active ? 'text-white/80' : 'text-slate-500')}>
                  {text}
                </span>
              </span>
            </>
          );
          const box = cn(
            'flex h-full w-full items-start gap-3 rounded-lg border p-3 text-sm',
            active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-900',
          );
          return (
            <li key={step}>
              {filter ? (
                <button
                  type="button"
                  aria-pressed={active}
                  className={cn(box, !active && 'hover:border-brand-300')}
                  onClick={() => set({ attention: active ? undefined : filter })}
                >
                  {body}
                </button>
              ) : step === 4 ? (
                <Link to="/admin/home-collections/reports" className={cn(box, 'hover:border-brand-300')}>
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>

      {PROBLEMS.some((k) => (counts[k] ?? 0) > 0 || attention === k) && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Problems">
          <span className="text-sm font-medium text-slate-700">Needs a look:</span>
          {PROBLEMS.filter((k) => (counts[k] ?? 0) > 0 || attention === k).map((key) => {
            const active = attention === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => set({ attention: active ? undefined : key })}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium',
                  active
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-amber-300 bg-amber-50 text-amber-900',
                )}
              >
                {ATTENTION[key]}
                <span
                  className={cn(
                    'rounded-full px-1.5 text-xs tabular-nums',
                    active ? 'bg-white/20' : 'bg-amber-200',
                  )}
                >
                  {counts[key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="filter-bar flex flex-wrap items-center gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Booking no., name or phone"
          maxLength={60}
        />
        <FilterSelect
          label="All statuses"
          value={get('status')}
          onChange={(status) => set({ status })}
          options={BOOKING_STATUS_OPTIONS}
        />
        <FilterSelect
          label="Any payment"
          value={get('paymentStatus')}
          onChange={(paymentStatus) => set({ paymentStatus })}
          options={PAYMENT_STATUS_OPTIONS}
        />
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(branchId) => set({ branchId })}
          options={branches}
        />
        <DatePicker label="Visit date" value={get('date')} onChange={(date) => set({ date })} clearable />
      </div>

      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {({ items, meta }) => (
          <>
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Patient', 'Status']}
              rowKey={(b) => b.id}
              minWidth={1100}
              dimmed={query.isPlaceholderData}
            />
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="bookings" />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
