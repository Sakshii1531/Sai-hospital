import { CreditCard, FlaskConical, Landmark, Lock, Smartphone, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Alert, Button, Spinner } from '@/components/ui';
import { BrandMark, useSiteLogo, useSiteName } from '@/features/settings';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';

import { useCompleteMockPayment, useMyPayment } from '../api';
import { payPath } from '../payable-pages';

type Method = 'upi' | 'card' | 'netbanking';

const METHODS: { id: Method; label: string; icon: LucideIcon; detail: string }[] = [
  { id: 'upi', label: 'UPI', icon: Smartphone, detail: 'success@upi' },
  { id: 'card', label: 'Card', icon: CreditCard, detail: '4111 1111 1111 1111 · 12/30 · 123' },
  { id: 'netbanking', label: 'Net banking', icon: Landmark, detail: 'Test Bank of India' },
];

/** How long "Processing payment…" shows, so the test gateway feels like a real one. */
const PROCESSING_MS = 1200;

/**
 * The mock payment gateway: stands in for Razorpay when it isn't configured (development and
 * demos). Shows the amount, lets the tester pick a method, then succeed or fail the payment.
 * No money moves; the server marks the item paid exactly as a real payment would.
 */
export function MockGatewayPage() {
  const { paymentId = '' } = useParams();
  const navigate = useNavigate();
  const siteName = useSiteName();
  const logo = useSiteLogo();
  const payment = useMyPayment(paymentId);
  const complete = useCompleteMockPayment();
  const [method, setMethod] = useState<Method>('upi');
  const [processing, setProcessing] = useState(false);

  if (payment.isPending) return <PageLoader />;
  if (payment.isError) return <Navigate to="/my-appointments" replace />;
  const p = payment.data;
  // Already finished (e.g. Back after paying): show the outcome.
  if (p.status !== 'pending' && !processing) return <Navigate to={`/pay/result/${p.id}`} replace />;

  const finish = (outcome: 'success' | 'failure') => {
    setProcessing(true);
    window.setTimeout(() => {
      complete.mutate(
        { id: p.id, outcome },
        {
          onSuccess: () => void navigate(`/pay/result/${p.id}`, { replace: true }),
          onError: () => setProcessing(false),
        },
      );
    }, PROCESSING_MS);
  };

  return (
    <div className="theme-site flex min-h-dvh flex-col bg-slate-100">
      <div className="flex items-center justify-center gap-2 bg-amber-400 px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 text-center text-xs font-semibold text-amber-950">
        <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
        TEST MODE · No real money is charged
      </div>

      <div className="flex flex-1 items-start justify-center p-4 sm:items-center">
        <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-xl ring-1 shadow-slate-900/5 ring-slate-200/70">
          {/* Merchant and amount */}
          <div className="relative bg-gradient-to-br from-brand-600 to-brand-800 px-5 pt-5 pb-6 text-white">
            <button
              type="button"
              aria-label="Cancel payment"
              disabled={processing}
              onClick={() => navigate(payPath(p.purpose, p.referenceId), { replace: true })}
              className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full text-white/80 hover:bg-white/15 disabled:opacity-40"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2.5">
              <BrandMark
                className="flex size-9 items-center justify-center rounded-xl bg-white font-bold text-brand-700"
                onDark
              />
              <div>
                {!logo && <p className="text-sm font-semibold">{siteName}</p>}
                <p className="text-[11px] text-brand-100">Test payment gateway</p>
              </div>
            </div>
            <p className="mt-5 text-xs text-brand-100">Amount payable</p>
            <p className="tabular text-3xl font-bold tracking-tight">{formatCurrency(p.amount)}</p>
            <p className="mt-1 line-clamp-2 text-sm text-brand-50">{p.description}</p>
          </div>

          {processing ? (
            <div className="flex flex-col items-center gap-3 px-5 py-14 text-center" role="status">
              <Spinner className="size-8 text-brand-600" />
              <p className="font-semibold text-slate-900">Processing payment…</p>
              <p className="text-sm text-slate-500">Please don't close this page or press Back.</p>
            </div>
          ) : (
            <div className="space-y-4 p-5">
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-slate-900">Pay with</legend>
                <div className="space-y-2">
                  {METHODS.map(({ id, label, icon: Icon, detail }) => (
                    <label
                      key={id}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors',
                        method === id
                          ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500'
                          : 'border-slate-200',
                      )}
                    >
                      <input
                        type="radio"
                        name="method"
                        value={id}
                        checked={method === id}
                        onChange={() => setMethod(id)}
                        className="sr-only"
                      />
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-lg',
                          method === id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-900">{label}</span>
                        <span className="block truncate font-mono text-xs text-slate-500">{detail}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-4 shrink-0 rounded-full border-2',
                          method === id ? 'border-[5px] border-brand-600' : 'border-slate-300',
                        )}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>

              {complete.isError && <Alert tone="error">{getErrorMessage(complete.error)}</Alert>}

              <Button
                size="lg"
                className="h-12 w-full rounded-xl text-[15px]"
                onClick={() => finish('success')}
              >
                <Lock className="size-4" aria-hidden="true" />
                Pay {formatCurrency(p.amount)}
              </Button>
              <Button
                variant="secondary"
                className="h-11 w-full rounded-xl border-red-200 text-red-700 hover:bg-red-50"
                onClick={() => finish('failure')}
              >
                Simulate a failed payment
              </Button>
              <p className="text-center text-[11px] text-slate-400">
                Demo gateway for testing. Use “Pay” for a successful payment, or simulate a failure.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
