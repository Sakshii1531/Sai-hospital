import { useState } from 'react';
import { z } from 'zod';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, TextField, type BadgeTone } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency, formatDate } from '@/lib/format';

import { useRefundProcessed, useRefunds, useRetryRefund, type HomeCollectionRefund } from '../../api';

const STATUS: Record<HomeCollectionRefund['status'], { label: string; tone: BadgeTone }> = {
  pending: { label: 'Pending', tone: 'warning' },
  processed: { label: 'Processed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};
const PROVIDER: Record<HomeCollectionRefund['provider'], string> = {
  razorpay: 'Razorpay',
  mock: 'Test gateway',
  manual: 'By hand (cash / counter)',
};

const settleSchema = z.object({
  reference: z.string().trim().min(2, 'Enter the UTR, transaction id or receipt no.').max(120),
});

function SettleDialog({ refund, onClose }: { refund: HomeCollectionRefund; onClose: () => void }) {
  const settle = useRefundProcessed();
  const [reference, setReference] = useState('');
  const { errors, validate } = useFieldErrors(settleSchema, { reference });
  return (
    <Modal open onClose={onClose} title={`Mark ${refund.refundNo} as refunded`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const data = validate();
          if (!data) return;
          settle.mutate({ id: refund.id, ...data }, { onSuccess: onClose });
        }}
      >
        {settle.isError && <Alert tone="error">{getErrorMessage(settle.error)}</Alert>}
        <p className="text-sm text-slate-600">
          {formatCurrency(refund.amount)} to {refund.patient.name}. Use this after paying the money back
          yourself (cash, bank transfer, UPI).
        </p>
        <TextField
          label="Reference"
          maxLength={120}
          error={errors.reference}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          hint="UTR, transaction id or receipt no."
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" isLoading={settle.isPending}>
            Mark refunded
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Admin: refunds for home collections, with the failed ones to retry or settle. */
export function RefundsPage() {
  const { page, get, set } = useListParams();
  const query = useRefunds({
    page,
    limit: 20,
    status: orUndefined(get('status')) as HomeCollectionRefund['status'] | undefined,
  });
  const retry = useRetryRefund();
  const [settling, setSettling] = useState<HomeCollectionRefund | null>(null);

  const columns: Column<HomeCollectionRefund>[] = [
    {
      header: 'Refund',
      cell: (r) => (
        <div>
          <p className="font-medium">{r.refundNo}</p>
          <p className="text-xs text-slate-500">
            {formatDate(r.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </p>
        </div>
      ),
    },
    {
      header: 'Booking',
      cell: (r) => (
        <Link to={`/admin/home-collections/${r.bookingId}`} className="text-brand-700 hover:underline">
          {r.bookingNo}
        </Link>
      ),
    },
    { header: 'Patient', cell: (r) => r.patient.name },
    { header: 'Amount', cell: (r) => <span className="tabular-nums">{formatCurrency(r.amount)}</span> },
    { header: 'Reason', cell: (r) => <span className="text-slate-600">{r.reason}</span> },
    {
      header: 'Status',
      cell: (r) => (
        <div className="space-y-0.5">
          <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
          <p className="text-xs text-slate-500">
            {PROVIDER[r.provider]}
            {r.gatewayRefundId && ` · ${r.gatewayRefundId}`}
            {r.reference && ` · ${r.reference}`}
          </p>
          {r.failureReason && <p className="text-xs text-red-700">{r.failureReason}</p>}
        </div>
      ),
    },
    {
      header: '',
      cell: (r) =>
        r.status === 'processed' ? null : (
          <div className="flex justify-end gap-1">
            {r.provider !== 'manual' && (
              <Button
                size="sm"
                variant="secondary"
                isLoading={retry.isPending && retry.variables === r.id}
                onClick={() => retry.mutate(r.id)}
              >
                Retry
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSettling(r)}>
              Mark refunded
            </Button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Home collection refunds"
        description="Cancellations, rejections and partial refunds. Failed gateway refunds can be retried."
        actions={
          <Link to="/admin/home-collections" className="text-sm font-medium text-brand-700">
            Bookings
          </Link>
        }
      />
      {retry.isError && <Alert tone="error">{getErrorMessage(retry.error)}</Alert>}
      <FilterSelect
        label="All refunds"
        value={get('status')}
        onChange={(status) => set({ status })}
        options={Object.entries(STATUS).map(([value, { label }]) => ({ value, label }))}
        className="max-md:w-full"
      />
      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {({ items, meta }) => (
          <>
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Patient', 'Amount']}
              rowKey={(r) => r.id}
              minWidth={960}
            />
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="refunds" />
            )}
          </>
        )}
      </QueryState>
      {settling && <SettleDialog refund={settling} onClose={() => setSettling(null)} />}
    </div>
  );
}
