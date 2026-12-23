import { CalendarClock, CalendarDays, FileSearch, FlaskConical, Hash, House, MapPin } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader } from '@/components/ui';
import { BookingQrButton } from '@/components/booking-qr/BookingQr';
import { bookingPath } from '@/features/combined-booking';
import {
  AwaitingPayment,
  ItemPaymentBadge,
  PayOnlineButton,
  ReceiptButton,
  useMyPayments,
} from '@/features/payments';
import { useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { LabOrder } from '@/types/api';
import { ForMemberTag } from '@/features/family';
import { ReviewAction } from '@/features/reviews';

import { useCancelLabOrder, useMyLabOrders } from '../api';
import { CollectionWindowTag } from '../components/CollectionWindow';
import { expiryRuleText, useLabHours } from '../collection-window';
import { LabOrderStatusBadge } from '../components/LabOrderStatusBadge';
import { OrderProgress } from '../components/OrderProgress';
import { ReportList } from '../components/ReportList';

/** "Complete Blood Count", or "Complete Blood Count + 2 more". */
function titleOf(o: LabOrder) {
  const shown = o.status === 'cancelled' ? o.items : o.items.filter((i) => !i.cancelledAt);
  const [first] = shown;
  if (!first) return 'Lab tests';
  return shown.length > 1 ? `${first.name} + ${shown.length - 1} more` : first.name;
}

const dayText = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** The invoice of a paid order, found among the patient's payments. */
function InvoiceButton({ orderId }: { orderId: string }) {
  const payment = useMyPayments({ page: 1, limit: 5, referenceId: orderId }).data?.items[0];
  return payment ? <ReceiptButton payment={payment} /> : null;
}

function OrderCard({
  order: o,
  cancelling,
  onCancel,
  highlighted = false,
}: {
  order: LabOrder;
  cancelling: boolean;
  onCancel: () => void;
  highlighted?: boolean;
}) {
  const lab = useLabHours();
  const active = o.status !== 'cancelled' && o.status !== 'expired';
  const toCome = o.status === 'ordered' || o.status === 'pending_payment';
  // The day passed without a visit: it can still be used until validUntil.
  const late = o.status === 'ordered' && o.validUntil !== undefined && o.date < hospitalToday();
  const invoice = o.paymentStatus === 'paid' && o.total > 0 && !o.combinedBookingId;
  const unpaid = active && o.paymentStatus === 'unpaid' && !o.combinedBookingId;
  const canCancel = unpaid && (o.status === 'ordered' || o.status === 'pending_payment');
  const showQr = o.status === 'ordered' && !o.combinedBookingId;
  const footerNote = o.combinedBookingId
    ? 'Booked together with a doctor visit.'
    : showQr
      ? 'Show the QR at the lab reception when you arrive.'
      : null;

  return (
    <article
      id={`order-${o.id}`}
      className={cn(
        'scroll-mt-24 overflow-hidden rounded-2xl border bg-white shadow-xs',
        highlighted ? 'border-brand-400 ring-2 ring-brand-200' : 'border-slate-200',
      )}
    >
      <header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex min-w-0 gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
            <FlaskConical className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-slate-900">{titleOf(o)}</h2>
              {o.forMember && <ForMemberTag member={o.forMember} />}
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
              <span className="tabular inline-flex items-center gap-1.5 font-mono text-xs text-slate-600">
                <Hash className="size-3.5 text-slate-400" aria-hidden="true" />
                {o.orderNo}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-slate-400" aria-hidden="true" />
                {formatDate(o.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4 text-slate-400" aria-hidden="true" />
                {o.branch.name}
              </span>
            </p>
            {toCome && <CollectionWindowTag value={o.collectionWindow} />}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          <LabOrderStatusBadge status={o.status} />
          {active && o.status !== 'pending_payment' && <ItemPaymentBadge status={o.paymentStatus} />}
        </div>
      </header>

      <div className="space-y-3 border-y border-slate-100 bg-slate-50/50 px-4 py-4 sm:px-8">
        <OrderProgress status={o.status} expiryRefund={o.expiryRefund} />
        {late && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Your visit day has passed. You can still come to the lab until {dayText(o.validUntil!)};{' '}
            {o.paymentStatus === 'paid'
              ? `${expiryRuleText(lab.expiryRefundPercent)}.`
              : 'after that the booking expires.'}
          </p>
        )}
        {o.fromHomeCollection && toCome && (
          <p className="flex items-start gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <House className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Instead of home collection {o.fromHomeCollection.bookingNo}: already paid there, so nothing more
            to pay.
          </p>
        )}
      </div>

      <div className={cn('grid grid-cols-1 divide-slate-100', active && 'lg:grid-cols-2 lg:divide-x')}>
        <section className="p-4 sm:p-5" aria-label="Tests">
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Tests</h3>
          <ul className="space-y-2 text-sm">
            {o.items.map((i) => (
              <li key={i.testId} className="flex items-baseline justify-between gap-3">
                <span className={cn('min-w-0', i.cancelledAt ? 'text-slate-400' : 'text-slate-800')}>
                  <span className={cn(i.cancelledAt && 'line-through')}>{i.name}</span>
                  {i.cancelledAt && <span className="ml-1.5 text-xs">Cancelled</span>}
                  {i.includes && (
                    <span className="block text-xs text-slate-500">
                      Includes: {i.includes.map((x) => x.name).join(', ')}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    'tabular shrink-0',
                    i.cancelledAt ? 'text-slate-400 line-through' : 'text-slate-600',
                  )}
                >
                  {formatCurrency(i.price)}
                </span>
              </li>
            ))}
            {o.discount > 0 && (
              <li className="flex justify-between gap-3 text-brand-700">
                <span>Membership saving</span>
                <span className="tabular">−{formatCurrency(o.discount)}</span>
              </li>
            )}
          </ul>
          <p className="mt-3 flex justify-between gap-3 border-t border-dashed border-slate-200 pt-3 font-semibold text-slate-900">
            <span>Total</span>
            <span className="tabular">{formatCurrency(o.total)}</span>
          </p>
        </section>

        {active && (
          <section className="border-t border-slate-100 p-4 sm:p-5 lg:border-t-0" aria-label="Reports">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Reports</h3>
            <ReportList order={o} />
          </section>
        )}
      </div>

      {(footerNote || unpaid || showQr || o.combinedBookingId || invoice) && (
        <footer className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0 text-sm text-slate-600">
            {unpaid && o.status === 'pending_payment' ? (
              <AwaitingPayment
                purpose="lab_order"
                referenceId={o.id}
                amount={o.total}
                holdUntil={o.holdExpiresAt}
              />
            ) : unpaid ? (
              <PayOnlineButton
                size="sm"
                purpose="lab_order"
                referenceId={o.id}
                amount={o.total}
                offlineHint="Pay at the lab counter on your visit."
              />
            ) : (
              footerNote
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canCancel && (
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
            {invoice && <InvoiceButton orderId={o.id} />}
            {showQr && <BookingQrButton bookingNo={o.orderNo} />}
            {o.combinedBookingId && (
              <Link
                to={bookingPath(o.combinedBookingId)}
                className={buttonStyles({ variant: 'secondary', size: 'sm' })}
              >
                View booking
              </Link>
            )}
          </div>
        </footer>
      )}
      {o.status === 'report_ready' && (
        <ReviewAction
          kind="lab_order"
          bookingId={o.id}
          about={o.items
            .filter((i) => !i.cancelledAt)
            .map((i) => i.name)
            .join(', ')}
          completedAt={o.reportReadyAt}
          className="px-4 pb-3 sm:px-5"
        />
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
  // From the "report ready" message: that order, brought into view.
  const [searchParams] = useSearchParams();
  const focus = searchParams.get('order');
  const loaded = query.data !== undefined;
  useEffect(() => {
    if (focus && loaded) document.getElementById(`order-${focus}`)?.scrollIntoView({ block: 'start' });
  }, [focus, loaded]);

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Lab orders & reports"
        description="Track your tests and download reports."
        actions={
          <Link to="/order-tests" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <FlaskConical className="size-4" aria-hidden="true" />
            Book lab tests
          </Link>
        }
      />
      {justOrdered && page === 1 && <Alert tone="success">Your tests are booked.</Alert>}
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
            <p className="text-sm text-slate-500">Book lab tests online and skip the queue at the lab.</p>
            <Link to="/order-tests" className={buttonStyles()}>
              <FlaskConical className="size-4" aria-hidden="true" />
              Browse tests
            </Link>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <div className="space-y-4">
              {items.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  highlighted={o.id === focus}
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
