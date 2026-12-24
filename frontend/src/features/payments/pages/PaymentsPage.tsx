import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Button, DatePicker, PageHeader, Stat, StatGroup } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { contactLine, formatCurrency, formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Payment, PaymentMethod, PaymentPurpose } from '@/types/api';

import { usePayments, useRevenue } from '../api';
import { PaymentStatusBadge } from '../components/PaymentBadges';
import { RefundList } from '../components/RefundList';
import { ReceiptButton } from '../components/ReceiptButton';
import { PAYMENT_METHOD_LABEL, PAYMENT_PURPOSE_LABEL, PAYMENT_RECORD_STATUS } from '../labels';

const options = <K extends string>(labels: Record<K, string | { label: string }>) =>
  (Object.entries(labels) as Array<[K, string | { label: string }]>).map(([value, l]) => ({
    value,
    label: typeof l === 'string' ? l : l.label,
  }));

export function PaymentsPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const today = hospitalToday();
  const from = get('from') || today;
  const to = get('to') || from;
  const branchId = orUndefined(get('branchId'));

  const openRefunds = get('refunds') === 'open';

  const revenue = useRevenue({ from, to, branchId });
  const query = usePayments({
    page,
    limit: 25,
    // Money still to give back is listed whatever day it was paid.
    ...(openRefunds ? { refunds: 'open' as const } : { from, to }),
    branchId,
    method: orUndefined(get('method')) as PaymentMethod | undefined,
    purpose: orUndefined(get('purpose')) as PaymentPurpose | undefined,
    status: orUndefined(get('status')) as Payment['status'] | undefined,
    search: orUndefined(get('search')),
  });

  const columns: Column<Payment>[] = [
    {
      header: 'Invoice',
      cell: (p) => (
        <>
          <p className="font-mono text-xs font-medium">
            {p.receiptNo || <span className="text-slate-400">Not paid</span>}
          </p>
          <p className="text-xs text-slate-500">
            {formatDate(p.paidAt ?? p.createdAt, {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </p>
        </>
      ),
    },
    {
      header: 'Patient',
      cell: (p) => (
        <>
          <p className="font-medium">{p.patient.name}</p>
          <p className="text-xs text-slate-500">{contactLine(p.patient)}</p>
        </>
      ),
    },
    {
      header: 'For',
      cell: (p) => (
        <>
          <p>{p.description}</p>
          <p className="text-xs text-slate-500">{p.branch?.name ?? 'All branches'}</p>
        </>
      ),
    },
    {
      header: 'Method',
      cell: (p) => (
        <>
          <p>{PAYMENT_METHOD_LABEL[p.method]}</p>
          {(p.recordedBy || p.note || p.razorpayPaymentId) && (
            <p className="text-xs text-slate-500">
              {p.razorpayPaymentId ?? [p.recordedBy?.name, p.note].filter(Boolean).join(' · ')}
            </p>
          )}
        </>
      ),
    },
    {
      header: 'Amount',
      className: 'text-right',
      cell: (p) => (
        <>
          <p className="font-medium">{formatCurrency(p.amount)}</p>
          {p.refundedAmount ? (
            <p className="text-xs text-slate-500">− {formatCurrency(p.refundedAmount)} refund</p>
          ) : null}
        </>
      ),
    },
    {
      header: 'Status',
      cell: (p) => (
        <>
          <PaymentStatusBadge payment={p} />
          <RefundList payment={p} />
        </>
      ),
    },
    {
      header: '',
      className: 'text-right',
      cell: (p) => <ReceiptButton payment={p} variant="ghost" label="PDF" />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Payments" description="Every receipt: online (Razorpay) and counter payments." />

      <div className="filter-bar flex flex-wrap items-center gap-2">
        <div className="filter-full flex items-center gap-2">
          <DatePicker
            label="From"
            value={from}
            max={today}
            // A range can't end before it starts: move the other end along.
            onChange={(day) => set({ from: day, ...(day > to && { to: day }) })}
            className="max-md:min-w-0 max-md:flex-1"
          />
          <span className="text-sm text-slate-500">to</span>
          <DatePicker
            label="To"
            value={to}
            min={from}
            max={today}
            onChange={(day) => set({ to: day })}
            className="max-md:min-w-0 max-md:flex-1"
          />
        </div>
        <Button variant="secondary" onClick={() => set({ from: undefined, to: undefined })}>
          Today
        </Button>
        <Button variant="secondary" onClick={() => set({ from: `${today.slice(0, 8)}01`, to: today })}>
          This month
        </Button>
      </div>

      <StatGroup className="grid-cols-2 lg:grid-cols-5 max-lg:[&>*:first-child]:col-span-2">
        <Stat
          label="Received"
          value={formatCurrency(revenue.data?.total ?? 0)}
          note={
            revenue.data?.refunded
              ? `${revenue.data.count} payments · ${formatCurrency(revenue.data.refunded)} refunded, ${formatCurrency(revenue.data.net)} kept`
              : `${revenue.data?.count ?? 0} payments`
          }
        />
        {(['online', 'cash', 'card', 'upi'] as const).map((m) => (
          <Stat
            key={m}
            label={PAYMENT_METHOD_LABEL[m]}
            value={formatCurrency(revenue.data?.byMethod[m] ?? 0)}
          />
        ))}
      </StatGroup>

      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Invoice no."
          maxLength={50}
        />
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(v) => set({ branchId: v })}
          options={branches}
        />
        <FilterSelect
          label="Any purpose"
          value={get('purpose')}
          onChange={(v) => set({ purpose: v })}
          options={options(PAYMENT_PURPOSE_LABEL)}
        />
        <FilterSelect
          label="Any method"
          value={get('method')}
          onChange={(v) => set({ method: v })}
          options={options(PAYMENT_METHOD_LABEL)}
        />
        <FilterSelect
          label="Any status"
          value={get('status')}
          onChange={(v) => set({ status: v })}
          options={options(PAYMENT_RECORD_STATUS)}
        />
        <Button
          variant={openRefunds ? 'primary' : 'secondary'}
          aria-pressed={openRefunds}
          onClick={() => set({ refunds: openRefunds ? undefined : 'open' })}
        >
          Refunds to give
        </Button>
      </div>

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={openRefunds ? 'No refunds to give' : 'No payments in this period'}
            description={
              openRefunds
                ? 'Everything cancelled after payment has been given back.'
                : 'Pick other dates or clear the filters.'
            }
          />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Patient', 'Amount']}
            rowKey={(p) => p.id}
            minWidth={1000}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="payments" />}
          />
        )}
      </QueryState>
    </div>
  );
}
