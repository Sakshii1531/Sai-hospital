import { CalendarDays, FileSearch, FlaskConical, Hash, MapPin } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader } from '@/components/ui';
import { BookingQrButton } from '@/components/booking-qr/BookingQr';
import { bookingPath } from '@/features/combined-booking';
import { AwaitingPayment, ItemPaymentBadge, PayOnlineButton } from '@/features/payments';
import { useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import type { LabOrder } from '@/types/api';
import { ForMemberTag } from '@/features/family';

import { useCancelLabOrder, useMyLabOrders } from '../api';
import { OrderProgress } from '../components/OrderProgress';
import { ReportList } from '../components/ReportList';

function OrderCard({
  order: o,
  cancelling,
  onCancel,
}: {
  order: LabOrder;
  cancelling: boolean;
  onCancel: () => void;
}) {
  const active = o.status !== 'cancelled';
  const count = active ? o.items.filter((i) => !i.cancelledAt).length : o.items.length;
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4 sm:p-5">
        <div className="flex min-w-0 gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
            <FlaskConical className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-slate-900">
              {count} test{count === 1 ? '' : 's'}
            </p>
            {o.forMember && <ForMemberTag member={o.forMember} className="mt-1" />}
            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Hash className="size-3.5" aria-hidden="true" />
                {o.orderNo}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                Visit {formatDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" aria-hidden="true" />
                {o.branch.name}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {active && <ItemPaymentBadge status={o.paymentStatus} />}
          {o.status === 'ordered' && !o.combinedBookingId && <BookingQrButton bookingNo={o.orderNo} />}
        </div>
      </header>

      <div className="space-y-4 px-4 pb-4 sm:px-5 sm:pb-5">
        <OrderProgress status={o.status} />

        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {o.items.map((i) => (
            <li key={i.testId} className="flex justify-between gap-3 px-3.5 py-2.5">
              <span className={i.cancelledAt ? 'text-slate-400' : 'text-slate-700'}>
                <span className={i.cancelledAt && 'line-through'}>{i.name}</span>
                {i.cancelledAt && ' · cancelled'}
              </span>
              <span className={i.cancelledAt ? 'text-slate-400 line-through' : 'text-slate-600'}>
                {formatCurrency(i.price)}
              </span>
            </li>
          ))}
          {o.discount > 0 && (
            <li className="flex justify-between gap-3 px-3.5 py-2.5 text-brand-700">
              <span>Membership saving</span>
              <span>−{formatCurrency(o.discount)}</span>
            </li>
          )}
          <li className="flex justify-between gap-3 bg-slate-50 px-3.5 py-2.5 font-semibold text-slate-900">
            <span>Total</span>
            <span>{formatCurrency(o.total)}</span>
          </li>
        </ul>

        {active && (
          <div>
            <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Reports</p>
            <ReportList order={o} />
          </div>
        )}
      </div>

      {o.combinedBookingId && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 text-sm text-slate-600 sm:px-5">
          Booked together with a doctor visit.
          <Link
            to={bookingPath(o.combinedBookingId)}
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            View booking
          </Link>
        </footer>
      )}
      {active && o.paymentStatus === 'unpaid' && !o.combinedBookingId && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
          {o.status === 'pending_payment' ? (
            <AwaitingPayment purpose="lab_order" referenceId={o.id} amount={o.total} holdUntil={o.holdExpiresAt} />
          ) : (
            <PayOnlineButton
              size="sm"
              purpose="lab_order"
              referenceId={o.id}
              amount={o.total}
              offlineHint="Pay at the lab counter on your visit."
            />
          )}
          {(o.status === 'ordered' || o.status === 'pending_payment') && (
            <Button
              size="sm"
              variant="ghost"
              className="text-red-700 hover:bg-red-50"
              isLoading={cancelling}
              onClick={onCancel}
            >
              Cancel order
            </Button>
          )}
        </footer>
      )}
    </article>
  );
}

/** Patient: lab orders, their progress, payment and report downloads. */
export function MyLabOrdersPage() {
  const { page, set } = useListParams();
  const query = useMyLabOrders({ page, limit: 10 });
  const cancel = useCancelLabOrder();
  const justOrdered = (useLocation().state as { ordered?: boolean } | null)?.ordered;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Lab orders & reports"
        description="Track your tests and download reports."

        actions={
          <Link to="/order-tests" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <FlaskConical className="size-4" aria-hidden="true" />
            Order tests
          </Link>
        }
      />
      {justOrdered && page === 1 && (
        <Alert tone="success">Order placed. Pay now or at the lab counter on your visit.</Alert>
      )}
      {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <FileSearch className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">No lab orders yet</p>
            <p className="text-sm text-slate-500">Order tests online and skip the queue at the lab.</p>
            <Link to="/order-tests" className={buttonStyles()}>
              <FlaskConical className="size-4" aria-hidden="true" />
              Browse tests
            </Link>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {items.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  cancelling={cancel.isPending && cancel.variables.id === o.id}
                  onCancel={() => {
                    if (window.confirm('Cancel this lab order?')) cancel.mutate({ id: o.id });
                  }}
                />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="orders" />
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
