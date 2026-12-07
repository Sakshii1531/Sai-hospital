import { CheckCircle2, CreditCard, Landmark, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { PaymentPurpose } from '@/types/api';

import { usePayable, usePaymentConfig, usePayOnline } from '../api';
import { isPaymentPurpose, PAYABLE_PAGES } from '../payable-pages';

/**
 * "How would you like to pay?" for one of the patient's items: right after booking a visit, or from
 * "Pay" on an unpaid item. Pay online now (Razorpay, or the test gateway in development) or at
 * the hospital.
 */
export function PayPage() {
  const { purpose, referenceId } = useParams();
  if (!isPaymentPurpose(purpose) || !referenceId) return <Navigate to="/my-appointments" replace />;
  return <PayScreen purpose={purpose} referenceId={referenceId} />;
}

function PayScreen({ purpose, referenceId }: { purpose: PaymentPurpose; referenceId: string }) {
  const justBooked = (useLocation().state as { booked?: boolean } | null)?.booked;
  const page = PAYABLE_PAGES[purpose];
  const payable = usePayable({ purpose, referenceId });
  const config = usePaymentConfig();
  const pay = usePayOnline();

  return (
    <div className="mx-auto max-w-lg space-y-4">
      {justBooked && (
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200/70">
          <CheckCircle2 className="size-9 shrink-0 text-emerald-600" aria-hidden="true" />
          <div>
            <h1 className="font-semibold text-emerald-900">Appointment booked!</h1>
            <p className="text-sm text-emerald-800">Pay now to skip the queue at the reception.</p>
          </div>
        </div>
      )}

      <QueryState query={payable}>
        {(item) => (
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <div className="border-b border-dashed border-slate-200 p-5">
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">{page.noun}</p>
              <p className="mt-1 text-[15px] font-medium text-slate-900">{item.description}</p>
              <div className="mt-4 flex items-end justify-between gap-3">
                <span className="text-sm text-slate-500">{item.payable ? 'Amount to pay' : 'Amount'}</span>
                <span className="tabular text-3xl font-bold tracking-tight text-slate-900">
                  {formatCurrency(item.amount)}
                </span>
              </div>
            </div>

            <div className="space-y-3 p-5">
              {!item.payable ? (
                <>
                  <Alert tone="info">{item.reason}</Alert>
                  <Link to={page.listPath} className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}>
                    Go to {page.listLabel}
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
                  <Link
                    to={page.listPath}
                    state={justBooked ? { booked: true } : undefined}
                    className={cn(
                      buttonStyles({ variant: 'secondary' }),
                      'h-12 w-full rounded-xl text-[15px]',
                    )}
                  >
                    <Wallet className="size-4" aria-hidden="true" />
                    Pay at the hospital
                  </Link>
                  <p className="text-center text-xs text-slate-500">{page.counterHint}</p>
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
