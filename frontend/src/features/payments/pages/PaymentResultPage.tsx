import { Check, Clock, Home, RotateCcw, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { cn } from '@/lib/cn';
import { clockTime, formatCurrency, formatDate } from '@/lib/format';
import type { Payment } from '@/types/api';

import { useMyPayment, usePayable } from '../api';
import { ReceiptButton } from '../components/ReceiptButton';
import { PAYABLE_PAGES, payPath } from '../payable-pages';

const primary = cn(buttonStyles({ size: 'lg' }), 'h-12 w-full rounded-xl text-[15px]');
const secondary = cn(
  buttonStyles({ variant: 'secondary', size: 'lg' }),
  'h-12 w-full rounded-xl text-[15px]',
);

/** After paying online: payment successful (with the receipt) or failed (try again). */
export function PaymentResultPage() {
  const { paymentId = '' } = useParams();
  const payment = useMyPayment(paymentId);
  return (
    <div className="mx-auto max-w-md">
      <QueryState query={payment}>{(p) => <Result payment={p} />}</QueryState>
    </div>
  );
}

function Result({ payment: p }: { payment: Payment }) {
  const payable = usePayable({ purpose: p.purpose, referenceId: p.referenceId });
  // Video consultations live under Video consultations.
  // Video consultations live under Video consultations; a home visit opens itself (with its code).
  const page = payable.data?.video
    ? { ...PAYABLE_PAGES[p.purpose], listPath: '/my-consultations', listLabel: 'Video consultations' }
    : p.purpose === 'home_visit'
      ? {
          ...PAYABLE_PAGES.home_visit,
          listPath: `/my-home-visits/${p.referenceId}`,
          listLabel: 'Home visit and your code',
        }
      : PAYABLE_PAGES[p.purpose];
  // Waiting for this payment to be confirmed: held until `holdUntil`.
  const holdUntil = payable.data?.payable ? payable.data.holdUntil : undefined;

  if (p.status === 'paid' || p.status === 'refund_due') {
    return (
      <Screen
        tone="success"
        title="Payment successful"
        text={
          p.status === 'refund_due'
            ? 'This was already paid, so this payment will be refunded to you.'
            : `${formatCurrency(p.amount)} paid. Download your receipt below, or find it in Bills & payments.`
        }
      >
        <dl className="divide-y divide-slate-100 rounded-2xl bg-white text-sm shadow-sm ring-1 ring-slate-200/70">
          <Row
            label="Amount paid"
            value={<span className="text-base font-bold">{formatCurrency(p.amount)}</span>}
          />
          <Row label="For" value={p.description} />
          {p.receiptNo && (
            <Row label="Invoice no." value={<span className="font-mono text-xs">{p.receiptNo}</span>} />
          )}
          {p.paidAt && (
            <Row
              label="Paid on"
              value={formatDate(p.paidAt, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            />
          )}
        </dl>
        <ReceiptButton
          payment={p}
          size="lg"
          className="flex w-full items-stretch [&>button]:h-12 [&>button]:w-full [&>button]:rounded-xl [&>button]:text-[15px]"
        />
        <Link to={page.listPath} className={primary}>
          View {page.listLabel.toLowerCase()}
        </Link>
        <Link to="/" className={secondary}>
          <Home className="size-4" aria-hidden="true" />
          Back to home
        </Link>
      </Screen>
    );
  }

  const failed = p.status === 'failed';
  return (
    <Screen
      tone={failed ? 'failure' : 'pending'}
      title={failed ? 'Payment failed' : 'Payment not completed'}
      text={
        failed
          ? `Your payment of ${formatCurrency(p.amount)} didn't go through. No money was taken from your account.`
          : 'The payment was not finished. No money was taken from your account.'
      }
    >
      <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200/70">
        <p className="text-slate-500">For</p>
        <p className="font-medium text-slate-900">{p.description}</p>
        {holdUntil && (
          <p className="mt-2 text-amber-800">
            Your booking is held until {clockTime(holdUntil)}. Pay by then to confirm it.
          </p>
        )}
      </div>
      <Link to={payPath(p.purpose, p.referenceId)} replace className={primary}>
        <RotateCcw className="size-4" aria-hidden="true" />
        Try again
      </Link>
      <Link to={page.listPath} className={secondary}>
        View {page.listLabel.toLowerCase()}
      </Link>
    </Screen>
  );
}

const TONES = {
  success: { icon: Check, ring: 'bg-emerald-100', dot: 'bg-emerald-500 shadow-emerald-500/30' },
  failure: { icon: X, ring: 'bg-red-100', dot: 'bg-red-500 shadow-red-500/30' },
  pending: { icon: Clock, ring: 'bg-amber-100', dot: 'bg-amber-500 shadow-amber-500/30' },
};

function Screen({
  tone,
  title,
  text,
  children,
}: {
  tone: keyof typeof TONES;
  title: string;
  text: string;
  children: ReactNode;
}) {
  const { icon: Icon, ring, dot } = TONES[tone];
  return (
    <div className="space-y-4 pt-4 lg:pt-8">
      <div className="flex flex-col items-center text-center" role="status">
        <span
          className={cn(
            'flex size-24 items-center justify-center rounded-full motion-safe:animate-[pop-in_400ms_cubic-bezier(0.2,0.9,0.3,1.3)]',
            ring,
          )}
        >
          <span
            className={cn('flex size-16 items-center justify-center rounded-full text-white shadow-lg', dot)}
          >
            <Icon className="size-8" strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1.5 max-w-xs text-sm text-slate-500">{text}</p>
      </div>
      <div className="space-y-3 pt-2">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  );
}
