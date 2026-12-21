import {
  CheckCircle2,
  CalendarX2,
  Clock3,
  CreditCard,
  Landmark,
  ReceiptText,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { clockTime, formatCurrency } from '@/lib/format';
import type { PaymentPurpose, Schemas } from '@/types/api';

import { usePayable, usePaymentConfig, usePayOnline } from '../api';
import { isPaymentPurpose, PAYABLE_PAGES, payPath } from '../payable-pages';

/**
 * Paying for one of the patient's items online (Razorpay, or the test gateway in development): right
 * after booking, or from "Pay" on an unpaid item. A booking made in the app is confirmed by this
 * payment, and its time is held only until `holdUntil`. Bookings made before that rule (confirmed,
 * unpaid) can still be paid at the reception, which the screen mentions; it offers no "pay later".
 */
export function PayPage() {
  const { purpose, referenceId } = useParams();
  if (!isPaymentPurpose(purpose) || !referenceId) return <Navigate to="/my-appointments" replace />;
  return <PayScreen purpose={purpose} referenceId={referenceId} />;
}

function PayScreen({ purpose, referenceId }: { purpose: PaymentPurpose; referenceId: string }) {
  // `booked`: true after a doctor booking, or the heading to show (e.g. "Lab tests ordered!").
  // `back`: the booking this bill is for.
  const { booked, back } = (useLocation().state as { booked?: boolean | string; back?: string } | null) ?? {};
  const justBooked = Boolean(booked);
  const page = PAYABLE_PAGES[purpose];
  const payable = usePayable({ purpose, referenceId });
  const config = usePaymentConfig();
  const pay = usePayOnline();

  // Waiting for this payment: held until then, confirmed by it.
  const holdUntil = payable.data?.payable ? payable.data.holdUntil : undefined;
  const left = useTimeLeft(holdUntil);
  // The hold ran out: ask again, so the page shows what the server now says (released, or still payable).
  const expired = left === 0;
  const { refetch } = payable;
  useEffect(() => {
    if (expired) void refetch();
  }, [expired, refetch]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {holdUntil ? (
        <div
          className="flex items-start gap-3.5 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200/70 sm:p-5"
          role="status"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
            <Clock3 className="size-5 text-amber-700" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h1 className="font-semibold text-amber-900">
                Pay by {clockTime(holdUntil)} to confirm your booking
              </h1>
              {left !== undefined && left > 0 && (
                <span className="tabular rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                  {mmss(left)} left
                </span>
              )}
            </div>
            <p className="mt-1 text-sm leading-relaxed text-amber-800">
              {justBooked ? 'Your time is held for you until then. ' : ''}
              Bookings in the app are confirmed once paid online. If it isn&apos;t paid by then, the booking
              is released.
            </p>
          </div>
        </div>
      ) : (
        justBooked &&
        payable.data &&
        !payable.data.released && (
          <div className="flex items-start gap-3.5 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200/70 sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle2 className="size-5 text-emerald-700" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-semibold text-emerald-900">
                {typeof booked === 'string' ? booked : 'Appointment booked!'}
              </h1>
              <p className="mt-1 text-sm text-emerald-800">
                {purpose === 'combined'
                  ? 'Here is the total bill for your visit and tests.'
                  : 'Pay now to skip the queue at the reception.'}
              </p>
            </div>
          </div>
        )
      )}

      <QueryState query={payable}>
        {(item) => (
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <ReceiptText className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                  {item.lines ? 'Bill summary' : 'Payment for'}
                </p>
                <p className="truncate font-semibold text-slate-900">
                  {item.lines ? page.noun : item.description}
                </p>
              </div>
            </div>

            <div className="px-5 py-4 sm:px-6">
              {item.lines && (
                <ul className="divide-y divide-slate-100 text-sm" aria-label="Bill">
                  {item.lines.map((line, i) => (
                    <li key={i} className="flex items-start justify-between gap-4 py-3 first:pt-0">
                      <span className="min-w-0">
                        <span className="font-medium text-slate-800">{line.description}</span>
                        {line.detail && (
                          <span className="mt-0.5 block text-xs text-slate-500">{line.detail}</span>
                        )}
                      </span>
                      <span
                        className={cn(
                          'tabular shrink-0 font-medium',
                          line.amount < 0 ? 'text-emerald-700' : 'text-slate-900',
                        )}
                      >
                        {line.amount < 0 ? `− ${formatCurrency(-line.amount)}` : formatCurrency(line.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl bg-brand-50 px-4 py-3.5 text-brand-900 ring-1 ring-brand-100',
                  item.lines && 'mt-3',
                )}
              >
                <span className="text-sm font-medium">
                  {item.lines ? 'Total' : item.payable ? 'Amount to pay' : 'Amount'}
                </span>
                <span className="tabular text-2xl font-bold tracking-tight">
                  {formatCurrency(item.amount)}
                </span>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-5 py-5 sm:px-6">
              {item.payable && config.data && !config.data.onlineEnabled ? (
                item.onlineOnly ? (
                  <Alert tone="error">
                    Online payment is not available right now, so this booking can&apos;t be confirmed. Please
                    try again later or contact the hospital.
                  </Alert>
                ) : (
                  <Alert tone="info">Online payment is not available right now. {page.counterHint}</Alert>
                )
              ) : null}
              {!item.payable && item.released ? (
                <Released item={item} listPath={page.listPath} listLabel={page.listLabel} />
              ) : !item.payable ? (
                <>
                  <Alert tone="info">{item.reason}</Alert>
                  {/* A combined bill that can't be paid whole: what is still unpaid is paid on its own. */}
                  {item.parts
                    ?.filter((part) => part.payable)
                    .map((part) => (
                      <Link
                        key={part.referenceId}
                        to={payPath(part.purpose, part.referenceId)}
                        className={cn(buttonStyles(), 'w-full')}
                      >
                        Pay {formatCurrency(part.amount)} for the{' '}
                        {PAYABLE_PAGES[part.purpose].noun.toLowerCase()}
                      </Link>
                    ))}
                  <Link
                    to={item.video ? '/my-consultations' : page.listPath}
                    className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}
                  >
                    Go to {item.video ? 'Video consultations' : page.listLabel}
                  </Link>
                </>
              ) : (
                <>
                  {config.data?.onlineEnabled && (
                    <>
                      <Button
                        size="lg"
                        className="h-12 w-full rounded-xl text-[15px]"
                        isLoading={pay.isPending}
                        onClick={() => pay.mutate({ purpose, referenceId })}
                      >
                        <CreditCard className="size-4" aria-hidden="true" />
                        Pay {formatCurrency(item.amount)} now
                      </Button>
                      {pay.isError && <Alert tone="error">{getErrorMessage(pay.error)}</Alert>}
                      {/* What the gateway accepts: information, not a choice (the gateway asks). */}
                      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>Pay with</span>
                        {[
                          { icon: Smartphone, label: 'UPI' },
                          { icon: CreditCard, label: 'Cards' },
                          { icon: Landmark, label: 'Net banking' },
                        ].map(({ icon: Icon, label }) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1 font-medium text-slate-600"
                          >
                            <Icon className="size-3.5 text-brand-600" aria-hidden="true" />
                            {label}
                          </span>
                        ))}
                      </p>
                    </>
                  )}
                  {/* Already confirmed (booked before payment came first, or by the hospital): the reception takes it too. */}
                  {!item.onlineOnly && config.data?.onlineEnabled && (
                    <p className="text-center text-xs text-slate-500">
                      Already confirmed. You can also {page.counterHint.charAt(0).toLowerCase()}
                      {page.counterHint.slice(1)}
                    </p>
                  )}
                  {!justBooked && (
                    <Link
                      to={back ?? page.listPath}
                      className="block text-center text-sm font-medium text-slate-600 hover:text-slate-900"
                    >
                      Back to {back ? 'the booking' : page.listLabel}
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </QueryState>

      <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
        Payments are encrypted and processed securely.
      </p>
    </div>
  );
}

/**
 * Not paid in time, so the booking (or, for a bill paid together, a part of it) was let go: say so
 * plainly and offer to book again. What is still payable of a combined bill is offered only after
 * saying what was let go, so the patient chooses to pay for it alone.
 */
function Released({
  item,
  listPath,
  listLabel,
}: {
  item: Schemas['Payable'];
  listPath: string;
  listLabel: string;
}) {
  const rest = item.parts?.filter((part) => part.payable) ?? [];
  const gone = item.parts?.filter((part) => !part.payable) ?? [];
  const noun = (purpose: keyof typeof PAYABLE_PAGES) => PAYABLE_PAGES[purpose].noun.toLowerCase();
  return (
    <>
      <div className="flex items-start gap-3 rounded-xl bg-red-50 p-4 ring-1 ring-red-200/70" role="alert">
        <CalendarX2 className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
        <div>
          <h2 className="font-semibold text-red-900">Time to pay ran out</h2>
          <p className="mt-1 text-sm leading-relaxed text-red-800">
            {rest.length
              ? `The ${gone.map((p) => noun(p.purpose)).join(' and ')} was released because it wasn't paid in time. No money was taken for it.`
              : "This booking wasn't paid in time, so it was released. No money was taken."}
          </p>
        </div>
      </div>
      <Link to="/book-appointment" className={cn(buttonStyles(), 'w-full')}>
        Book again
      </Link>
      {rest.length > 0 && (
        <>
          <p className="text-center text-xs text-slate-500">Or keep only what is still booked:</p>
          {rest.map((part) => (
            <Link
              key={part.referenceId}
              to={payPath(part.purpose, part.referenceId)}
              className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}
            >
              Pay {formatCurrency(part.amount)} for the {noun(part.purpose)} only
            </Link>
          ))}
        </>
      )}
      <Link
        to={listPath}
        className="block text-center text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        Go to {listLabel}
      </Link>
    </>
  );
}

/** Milliseconds until `until`, ticking every second (0 once passed); undefined without a time. */
function useTimeLeft(until: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, new Date(until).getTime() - now) : undefined;
}

/** 14:05 for 14 minutes 5 seconds. */
const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
