import { Plus } from 'lucide-react';
import { useState } from 'react';

import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, DatePicker, Modal, PageHeader } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { ItemPaymentBadge, RecordPaymentModal, type CounterPaymentItem } from '@/features/payments';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { contactLine, formatCurrency, formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { LabOrder, LabOrderStatus } from '@/types/api';
import { ForMemberTag, IntakeFacts } from '@/features/family';

import { useLabOrders, useSetLabOrderStatus } from '../api';
import { LabOrderForm } from '../components/LabOrderForm';
import { LabOrderStatusBadge } from '../components/LabOrderStatusBadge';
import { ReportList } from '../components/ReportList';
import { LAB_ORDER_STATUS_OPTIONS, NEXT_LAB_ACTIONS } from '../status';

/** Lab desk: every order across branches, from sample collection to report upload. */
export function LabOrdersPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const query = useLabOrders({
    page,
    limit: 20,
    branchId: orUndefined(get('branchId')),
    patientId: orUndefined(get('patientId')),
    date: orUndefined(get('date')),
    status: orUndefined(get('status')) as LabOrderStatus | undefined,
    paymentStatus: orUndefined(get('paymentStatus')) as LabOrder['paymentStatus'] | undefined,
    search: orUndefined(get('search')),
  });
  const setStatus = useSetLabOrderStatus();
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<CounterPaymentItem | null>(null);

  const columns: Column<LabOrder>[] = [
    {
      header: 'Order',
      cell: (o) => (
        <>
          <p className="font-mono text-xs font-semibold">{o.orderNo}</p>
          <p className="text-xs text-slate-500">
            Visit {formatDate(o.date, { day: 'numeric', month: 'short' })} · {o.branch.name}
          </p>
        </>
      ),
    },
    {
      header: 'Patient',
      cell: (o) => (
        <>
          <p className="font-medium">{o.patient.name}</p>
          <p className="text-xs text-slate-500">{contactLine(o.patient)}</p>
          {o.forMember && <ForMemberTag member={o.forMember} className="mt-1" />}
          {o.intake && (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs font-medium text-brand-700">Booking form</summary>
              <div className="mt-2 min-w-52">
                <IntakeFacts intake={o.intake} />
              </div>
            </details>
          )}
        </>
      ),
    },
    {
      header: 'Tests',
      cell: (o) => (
        <ul className="max-w-56 text-sm">
          {o.items.map((i) => (
            <li key={i.testId} className={i.cancelledAt && 'text-slate-400'}>
              <span className={i.cancelledAt && 'line-through'}>{i.name}</span>
              {i.cancelledAt && ' (cancelled)'}
            </li>
          ))}
        </ul>
      ),
    },
    {
      header: 'Amount',
      cell: (o) => (
        <div className="space-y-1">
          <p className="font-medium">{formatCurrency(o.total)}</p>
          {o.status !== 'cancelled' && <ItemPaymentBadge status={o.paymentStatus} />}
        </div>
      ),
    },
    { header: 'Status', cell: (o) => <LabOrderStatusBadge status={o.status} /> },
    { header: 'Report', cell: (o) => <ReportList order={o} admin /> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (o) => (
        <div className="flex flex-wrap justify-end gap-1">
          {/* App orders waiting for their online payment are not paid at the counter. */}
          {o.paymentStatus === 'unpaid' && o.status !== 'cancelled' && o.status !== 'pending_payment' && (
            <Button
              size="sm"
              onClick={() =>
                setPaying({
                  purpose: 'lab_order',
                  referenceId: o.id,
                  amount: o.total,
                  title: `${o.orderNo} · ${o.patient.name}`,
                })
              }
            >
              Take payment
            </Button>
          )}
          {NEXT_LAB_ACTIONS[o.status].map((action) => (
            <Button
              key={action.status}
              size="sm"
              variant={action.status === 'cancelled' ? 'ghost' : 'secondary'}
              disabled={setStatus.isPending && setStatus.variables.id === o.id}
              onClick={() => {
                if (action.status === 'cancelled' && !window.confirm(`Cancel order ${o.orderNo}?`)) return;
                setStatus.mutate({ id: o.id, status: action.status });
              }}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Lab orders"
        description="Pathology and radiology orders. Uploading a report marks the order ready for the patient."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New lab order
          </Button>
        }
      />
      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Order no."
          maxLength={50}
        />
        <DatePicker label="Visit date" value={get('date')} onChange={(date) => set({ date })} clearable />
        <Button variant="secondary" onClick={() => set({ date: hospitalToday() })}>
          Today
        </Button>
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(v) => set({ branchId: v })}
          options={branches}
        />
        <FilterSelect
          label="Any status"
          value={get('status')}
          onChange={(v) => set({ status: v })}
          options={LAB_ORDER_STATUS_OPTIONS}
        />
        <FilterSelect
          label="Any payment"
          value={get('paymentStatus')}
          onChange={(v) => set({ paymentStatus: v })}
          options={[
            { value: 'unpaid', label: 'Unpaid' },
            { value: 'paid', label: 'Paid' },
          ]}
        />
      </div>
      {get('patientId') && (
        <Alert
          tone="info"
          action={
            <Button size="sm" variant="ghost" onClick={() => set({ patientId: undefined })}>
              Show all patients
            </Button>
          }
        >
          Showing one patient's lab orders.
        </Alert>
      )}
      {setStatus.isError && <Alert tone="error">{getErrorMessage(setStatus.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No lab orders found" description="Try another date or clear the filters." />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Patient', 'Status']}
            rowKey={(o) => o.id}
            minWidth={1180}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="orders" />}
          />
        )}
      </QueryState>
      <RecordPaymentModal item={paying} onClose={() => setPaying(null)} />
      <Modal open={creating} onClose={() => setCreating(false)} title="New lab order" size="lg">
        <LabOrderForm
          forPatient={false}
          onDone={() => setCreating(false)}
          onCancel={() => setCreating(false)}
        />
      </Modal>
    </div>
  );
}
