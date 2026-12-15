import { CheckCircle2, Clock3, CreditCard, Landmark, ShieldCheck, Smartphone } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { clockTime, formatCurrency } from '@/lib/format';
import type { PaymentPurpose } from '@/types/api';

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

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {holdUntil ? (
        <div
          className="flex items-center gap-3 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200/70"
          role="status"
        >
          <Clock3 className="size-9 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <h1 className="font-semibold text-amber-900">
              Pay by {clockTime(holdUntil)} to confirm your booking
            </h1>
            <p className="text-sm text-amber-800">
              {justBooked ? 'Your time is held for you until then. ' : ''}
              Bookings in the app are confirmed once paid online. If it isn&apos;t paid by then, the booking is
              released.
            </p>
          </div>
        </div>
      ) : (
        justBooked &&
        payable.data && (
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200/70">
            <CheckCircle2 className="size-9 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <h1 className="font-semibold text-emerald-900">
                {typeof booked === 'string' ? booked : 'Appointment booked!'}
              </h1>
              <p className="text-sm text-emerald-800">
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
            <div className="border-b border-dashed border-slate-200 p-5">
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                {item.lines ? `${page.noun} · bill` : page.noun}
              </p>
              {item.lines ? (
                <ul className="mt-3 space-y-2 text-sm" aria-label="Bill">
                  {item.lines.map((line, i) => (
                    <li key={i} className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="text-slate-800">{line.description}</span>
                        {line.detail && <span className="block text-xs text-slate-500">{line.detail}</span>}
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
              ) : (
                <p className="mt-1 text-[15px] font-medium text-slate-900">{item.description}</p>
              )}
              <div
                className={cn(
                  'mt-4 flex items-end justify-between gap-3',
                  item.lines && 'border-t border-slate-200 pt-3',
                )}
              >
                <span className="text-sm text-slate-500">
                  {item.lines ? 'Total' : item.payable ? 'Amount to pay' : 'Amount'}
                </span>
                <span className="tabular text-3xl font-bold tracking-tight text-slate-900">
                  {formatCurrency(item.amount)}
                </span>
              </div>
            </div>

            <div className="space-y-3 p-5">
              {item.payable && config.data && !config.data.onlineEnabled ? (
                item.onlineOnly ? (
                  <Alert tone="error">
                    Online payment is not available right now, so this booking can&apos;t be confirmed. Please try
                    again later or contact the hospital.
                  </Alert>
                ) : (
                  <Alert tone="info">Online payment is not available right now. {page.counterHint}</Alert>
                )
              ) : null}
              {!item.payable ? (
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
                        Pay {formatCurrency(part.amount)} for the {PAYABLE_PAGES[part.purpose].noun.toLowerCase()}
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
                      <ul className="grid grid-cols-3 gap-2 text-center text-xs text-slate-600">
                        {[
                          { icon: Smartphone, label: 'UPI' },
                          { icon: CreditCard, label: 'Cards' },
                          { icon: Landmark, label: 'Net banking' },
                        ].map(({ icon: Icon, label }) => (
                          <li
                            key={label}
                            className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 py-2.5"
                          >
                            <Icon className="size-4 text-brand-600" aria-hidden="true" />
                            {label}
                          </li>
                        ))}
                      </ul>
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
