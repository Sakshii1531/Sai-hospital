import { Settings2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, DatePicker, Modal, PageHeader } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { useDoctorOptions } from '@/features/doctors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Consultation, ConsultationStatus } from '@/types/api';

import { useConsultations, useMyDoctor } from '../../api';
import { ConsultationStatusBadge } from '../../components/ConsultationStatusBadge';
import { TeleconsultSettingsForm } from '../../components/TeleconsultSettingsForm';
import { CONSULTATION_STATUS_OPTIONS, PAYMENT_STATE_LABEL, refundLabel } from '../../status';

const REFUND_OPTIONS = [
  { value: 'failed', label: 'Refund failed' },
  { value: 'manual', label: 'Refund by hand' },
];

/**
 * Online consultations in the admin panel. A doctor's account (teleconsult.conduct) sees only
 * their own; staff with teleconsult.view see all, and can filter for refunds needing attention.
 */
export function AdminConsultationsPage() {
  const { page, get, set } = useListParams();
  const { can } = usePermissions();
  const staff = can('teleconsult.view');
  const myDoctor = useMyDoctor({ enabled: can('teleconsult.conduct') });
  const doctors = useDoctorOptions();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const query = useConsultations({
    page,
    limit: 25,
    status: orUndefined(get('status')) as ConsultationStatus | undefined,
    doctorId: orUndefined(get('doctorId')),
    date: orUndefined(get('date')),
    refund: orUndefined(get('refund')) as 'failed' | 'manual' | undefined,
  });
  const notLinked = !staff && myDoctor.data && !myDoctor.data.doctor;

  const columns: Column<Consultation>[] = [
    {
      header: 'When',
      cell: (c) => (
        <span className="whitespace-nowrap">
          {formatDate(c.startsAt, { day: 'numeric', month: 'short' })}
          <span className="block text-xs text-slate-500">
            {formatDate(c.startsAt, { hour: 'numeric', minute: '2-digit' })}
          </span>
        </span>
      ),
    },
    {
      header: 'Patient',
      cell: (c) => (
        <span>
          <span className="font-medium text-slate-900">{c.patient?.name}</span>
          {c.patient?.relation && (
            <span className="block text-xs text-slate-500">via {c.patient.accountHolder}</span>
          )}
        </span>
      ),
    },
    ...(staff ? [{ header: 'Doctor', cell: (c: Consultation) => c.doctor.name }] : []),
    { header: 'Status', cell: (c) => <ConsultationStatusBadge consultation={c} /> },
    {
      header: 'Payment',
      cell: (c) => (
        <span className="text-sm">
          {formatCurrency(c.appointment.fee)}
          <span className="block text-xs text-slate-500">
            {refundLabel(c.refund) ?? PAYMENT_STATE_LABEL[c.paymentState]}
          </span>
        </span>
      ),
    },
    {
      header: '',
      className: 'text-right',
      cell: (c) => (
        <Link
          to={`/admin/consultations/${c.id}`}
          className="text-sm font-medium text-brand-700 hover:underline"
        >
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Video consultations"
        description={staff ? 'Online consultations across doctors.' : 'Your online consultations.'}
        actions={
          can('settings.manage') && (
            <Button variant="secondary" onClick={() => setSettingsOpen(true)}>
              <Settings2 className="size-4" aria-hidden="true" />
              Policy
            </Button>
          )
        }
      />
      {notLinked && (
        <Alert tone="info" title="Your account isn't linked to a doctor">
          Ask an administrator to link your account in Doctors → Edit → "Admin panel account".
        </Alert>
      )}
      <div className="filter-bar flex flex-wrap gap-2">
        <FilterSelect
          label="All statuses"
          value={get('status')}
          onChange={(v) => set({ status: v })}
          options={CONSULTATION_STATUS_OPTIONS}
        />
        {staff && (
          <FilterSelect
            label="All doctors"
            value={get('doctorId')}
            onChange={(v) => set({ doctorId: v })}
            options={doctors}
          />
        )}
        {staff && (
          <FilterSelect
            label="Any refund"
            value={get('refund')}
            onChange={(v) => set({ refund: v })}
            options={REFUND_OPTIONS}
          />
        )}
        <DatePicker label="Date" value={get('date')} onChange={(date) => set({ date })} clearable />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No consultations" description="Nothing matches these filters." />}
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Patient', 'When']}
              rowKey={(c) => c.id}
              dimmed={query.isPlaceholderData}
            />
            <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="consultations" />
          </div>
        )}
      </QueryState>
      {settingsOpen && (
        <Modal open onClose={() => setSettingsOpen(false)} title="Video consultation policy">
          <TeleconsultSettingsForm onDone={() => setSettingsOpen(false)} />
        </Modal>
      )}
    </div>
  );
}
