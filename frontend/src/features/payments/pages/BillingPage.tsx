import {
  BadgePercent,
  ClipboardPlus,
  FlaskConical,
  House,
  ReceiptText,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { PageHeader } from '@/components/ui';
import { useListParams } from '@/hooks/use-list-params';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Payment, PaymentPurpose } from '@/types/api';

import { useMyPayments } from '../api';
import { PaymentStatusBadge } from '../components/PaymentBadges';
import { ReceiptButton } from '../components/ReceiptButton';
import { PAYMENT_METHOD_LABEL, PAYMENT_PURPOSE_LABEL } from '../labels';

const PURPOSE_STYLE: Record<PaymentPurpose, { icon: LucideIcon; tone: string }> = {
  appointment: { icon: Stethoscope, tone: 'bg-brand-50 text-brand-700' },
  lab_order: { icon: FlaskConical, tone: 'bg-violet-50 text-violet-700' },
  membership: { icon: BadgePercent, tone: 'bg-amber-50 text-amber-700' },
  home_collection: { icon: House, tone: 'bg-sky-50 text-sky-700' },
  home_visit: { icon: Stethoscope, tone: 'bg-teal-50 text-teal-700' },
  combined: { icon: ClipboardPlus, tone: 'bg-emerald-50 text-emerald-700' },
};

/** Receipts grouped by month, newest first (the API already sorts them). */
function byMonth(items: Payment[]) {
  const groups: Array<{ month: string; items: Payment[] }> = [];
  for (const p of items) {
    const month = formatDate(p.paidAt ?? p.createdAt, { month: 'long', year: 'numeric' });
    const last = groups.at(-1);
    if (last?.month === month) last.items.push(p);
    else groups.push({ month, items: [p] });
  }
  return groups;
}

/** Patient: receipts for everything they've paid. Unpaid items are paid from their own pages. */
export function BillingPage() {
  const { page, set } = useListParams();
  const query = useMyPayments({ page, limit: 20 });

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Bills & payments"
        description="Receipts for consultations, lab tests and memberships."
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <ReceiptText className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">No payments yet</p>
            <p className="text-sm text-slate-500">Your receipts will appear here after you pay.</p>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-5">
            {byMonth(items).map((group) => (
              <section key={group.month}>
                <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  {group.month}
                </h2>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {group.items.map((p) => {
                    const { icon: Icon, tone } = PURPOSE_STYLE[p.purpose];
                    return (
                      <li key={p.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                        <span
                          className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${tone}`}
                        >
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900">{p.description}</p>
                          <p className="truncate text-xs text-slate-500">
                            {PAYMENT_PURPOSE_LABEL[p.purpose]} ·{' '}
                            {formatDate(p.paidAt ?? p.createdAt, { day: 'numeric', month: 'short' })} ·{' '}
                            {PAYMENT_METHOD_LABEL[p.method]}
                          </p>
                          {p.receiptNo && (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-400">{p.receiptNo}</p>
                          )}
                        </div>
                        <ReceiptButton
                          payment={p}
                          variant="ghost"
                          label="Invoice"
                          className="hidden sm:inline-flex"
                        />
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <p className="font-semibold text-slate-900">{formatCurrency(p.amount)}</p>
                          <PaymentStatusBadge status={p.status} />
                          <ReceiptButton payment={p} variant="ghost" label="Invoice" className="sm:hidden" />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="payments" />
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
