import { Plus } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';

import {
  DataTable,
  FilterSelect,
  FormActions,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import {
  Alert,
  Badge,
  Button,
  Modal,
  PageHeader,
  SelectField,
  TextField,
  type BadgeTone,
} from '@/components/ui';
import { COUNTER_METHOD_OPTIONS } from '@/features/payments';
import { PatientPicker } from '@/features/users';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { contactLine, formatCurrency, formatDate } from '@/lib/format';
import type { Membership } from '@/types/api';

import { usePlans } from '../api';
import { BENEFIT_KEYS, BENEFITS } from '../benefits';
import { CancelMembershipDialog } from '../components/CancelMembershipDialog';
import { useMemberships, useRedeemCheckup, useSellMembership } from '../memberships.api';

const STATUS: Record<Membership['status'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  upcoming: { label: 'Renewal, starts later', tone: 'info' },
  pending: { label: 'Awaiting payment', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

const sellSchema = z.object({
  patientId: z.string().min(1, 'Choose the patient'),
  planId: z.string().min(1, 'Choose the plan'),
});

function SellMembershipForm({ onDone }: { onDone: () => void }) {
  const plans = usePlans({ page: 1, limit: 100, isActive: 'true' });
  const sell = useSellMembership();
  const [form, setForm] = useState({ patientId: '', planId: '', method: 'cash', note: '' });
  const update = (next: Partial<typeof form>) => setForm((f) => ({ ...f, ...next }));
  const { errors, validate } = useFieldErrors(sellSchema, form);
  const plan = plans.data?.items.find((p) => p.id === form.planId);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!validate()) return;
        sell.mutate(
          {
            patientId: form.patientId,
            planId: form.planId,
            method: form.method as 'cash' | 'card' | 'upi',
            note: form.note.trim() || undefined,
          },
          { onSuccess: onDone },
        );
      }}
    >
      {sell.isError && <Alert tone="error">{getErrorMessage(sell.error)}</Alert>}
      <PatientPicker
        value={form.patientId}
        onChange={(patientId) => update({ patientId })}
        error={errors.patientId}
      />
      <SelectField
        label="Plan"
        placeholder="Choose plan"
        value={form.planId}
        onChange={(e) => update({ planId: e.target.value })}
        error={errors.planId}
        options={(plans.data?.items ?? []).map((p) => ({
          value: p.id,
          label: `${p.name} · ${formatCurrency(p.price)}`,
        }))}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          label="Paid by"
          value={form.method}
          onChange={(e) => update({ method: e.target.value })}
          options={COUNTER_METHOD_OPTIONS}
        />
        <TextField
          label="Reference (optional)"
          maxLength={300}
          value={form.note}
          onChange={(e) => update({ note: e.target.value })}
        />
      </div>
      <p className="text-xs text-slate-500">
        A patient with a running membership is renewed: the new one starts when the current one ends.
      </p>
      <FormActions
        onCancel={onDone}
        isPending={sell.isPending}
        submitLabel={plan ? `Take ${formatCurrency(plan.price)} and activate` : 'Activate membership'}
      />
    </form>
  );
}

/** Patients' memberships, and selling one at the counter. */
export function MembersPage() {
  const { page, get, set } = useListParams();
  const plans = usePlans({ page: 1, limit: 100 });
  const memberNo = orUndefined(get('memberNo'));
  const query = useMemberships({
    page,
    limit: 25,
    planId: orUndefined(get('planId')),
    memberNo,
    // Looking up a member ID finds it whatever its status.
    status:
      (orUndefined(get('status')) as Membership['status'] | undefined) ?? (memberNo ? undefined : 'active'),
  });
  const [selling, setSelling] = useState(false);
  const [cancelling, setCancelling] = useState<Membership>();
  const redeem = useRedeemCheckup();

  const columns: Column<Membership>[] = [
    {
      header: 'Member ID',
      cell: (m) => (
        <span className="font-mono text-xs font-semibold whitespace-nowrap">{m.memberNo ?? '—'}</span>
      ),
    },
    {
      header: 'Patient',
      cell: (m) => (
        <>
          <p className="font-medium">{m.patient.name}</p>
          <p className="text-xs text-slate-500">{contactLine(m.patient)}</p>
        </>
      ),
    },
    { header: 'Plan', cell: (m) => m.plan.name },
    {
      header: 'Valid',
      cell: (m) => (m.startsAt && m.endsAt ? `${formatDate(m.startsAt)} – ${formatDate(m.endsAt)}` : '—'),
    },
    {
      header: 'Benefits',
      cell: (m) => {
        // Counted benefits get their own columns; the rest are listed for staff to apply.
        const others = BENEFIT_KEYS.filter((k) => BENEFITS[k].kind !== 'count')
          .map((k) => m.benefits.find((b) => b.key === k))
          .filter((b) => b !== undefined);
        return others.length ? (
          <div className="flex max-w-xs flex-wrap gap-1">
            {others.map((b) => (
              <Badge key={b.key} tone={b.key.endsWith('_discount') ? 'info' : 'neutral'}>
                {BENEFITS[b.key].short(b)}
              </Badge>
            ))}
          </div>
        ) : (
          '—'
        );
      },
    },
    {
      header: 'Free visits',
      cell: (m) =>
        m.freeConsultations > 0 ? `${m.freeConsultationsLeft} of ${m.freeConsultations} left` : '—',
    },
    {
      header: 'Health check-ups',
      cell: (m) =>
        m.freeCheckups > 0 ? (
          <div className="flex items-center gap-2">
            <span className="tabular whitespace-nowrap">
              {m.freeCheckupsLeft} of {m.freeCheckups} left
            </span>
            {m.status === 'active' && m.freeCheckupsLeft > 0 && (
              <Button
                size="sm"
                variant="secondary"
                isLoading={redeem.isPending && redeem.variables === m.id}
                onClick={() => {
                  if (window.confirm(`Mark one free health check-up as used for ${m.patient.name}?`))
                    redeem.mutate(m.id);
                }}
              >
                Use
              </Button>
            )}
          </div>
        ) : (
          '—'
        ),
    },
    { header: 'Sold', cell: (m) => (m.soldBy === 'admin' ? 'At counter' : 'Online') },
    {
      header: 'Status',
      cell: (m) => (
        <>
          <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge>
          {m.status === 'cancelled' && m.refundAmount !== undefined && (
            <p className="mt-1 text-xs whitespace-nowrap text-slate-500">
              {m.refundAmount > 0 ? `${formatCurrency(m.refundAmount)} refunded` : 'No refund'}
            </p>
          )}
        </>
      ),
    },
    {
      header: '',
      cell: (m) =>
        (m.status === 'active' || m.status === 'upcoming' || m.status === 'pending') && (
          <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setCancelling(m)}>
            Cancel
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Members"
        description="Consultation and test discounts, free visits and priority apply automatically. Hospitalisation and pharmacy discounts are listed here for billing."
        actions={
          <Button onClick={() => setSelling(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Sell membership
          </Button>
        }
      />
      {redeem.isError && <Alert tone="error">{getErrorMessage(redeem.error)}</Alert>}
      <div className="flex flex-wrap gap-2">
        <div className="w-full sm:w-64">
          <SearchInput
            value={get('memberNo')}
            onChange={(value) => set({ memberNo: value.trim() })}
            placeholder="Member ID, e.g. MEM-7K2P-9XQ4"
            maxLength={40}
          />
        </div>
        <FilterSelect
          label="Active"
          value={get('status') === 'active' ? '' : get('status')}
          onChange={(status) => set({ status })}
          options={(['upcoming', 'expired', 'pending', 'cancelled'] as const).map((s) => ({
            value: s,
            label: STATUS[s].label,
          }))}
        />
        <FilterSelect
          label="All plans"
          value={get('planId')}
          onChange={(planId) => set({ planId })}
          options={(plans.data?.items ?? []).map((p) => ({ value: p.id, label: p.name }))}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No memberships found" />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(m) => m.id}
            minWidth={1100}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="memberships" />}
          />
        )}
      </QueryState>
      <CancelMembershipDialog membership={cancelling} onClose={() => setCancelling(undefined)} />
      <Modal open={selling} onClose={() => setSelling(false)} title="Sell membership">
        <SellMembershipForm onDone={() => setSelling(false)} />
      </Modal>
    </div>
  );
}
