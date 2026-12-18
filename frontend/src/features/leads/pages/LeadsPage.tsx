import { useState } from 'react';

import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Badge, Button, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatDate, formatMoment, formatTimeOfDay, telLink } from '@/lib/format';
import type { QueryOf } from '@/types/api';

import { useLeads, type Lead, type LeadService, type LeadStatus } from '../api';
import { LeadDetails } from '../components/LeadDetails';
import { leadPhoneText, LEAD_STATUS, LEAD_STEP, SERVICE_LABEL } from '../labels';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All, booked ones too' },
  ...(Object.keys(LEAD_STATUS) as LeadStatus[]).map((value) => ({ value, label: LEAD_STATUS[value].label })),
];
const SERVICE_OPTIONS = (Object.keys(SERVICE_LABEL) as LeadService[]).map((value) => ({
  value,
  label: SERVICE_LABEL[value],
}));

/**
 * Admin: people who started booking and left their details, how far they got, and whether they
 * booked in the end. Opens on those still to win back; a booking that is paid moves itself out.
 */
export function LeadsPage() {
  const { page, get, set } = useListParams();
  const status = get('status') || 'open';
  const query = useLeads({
    page,
    limit: 20,
    status: status === 'all' ? undefined : (status as QueryOf<'/leads'>['status']),
    serviceType: orUndefined(get('service')) as LeadService | undefined,
    search: orUndefined(get('search')),
  });
  const [openId, setOpenId] = useState<string | null>(null);
  // The list's latest copy, so the window shows a change as soon as it is saved. Kept when the
  // change (closing it) takes it out of the list.
  const [last, setLast] = useState<Lead | null>(null);
  const listed = query.data?.items.find((l) => l.id === openId);
  if (listed && listed !== last) setLast(listed);

  const columns: Column<Lead>[] = [
    {
      header: 'Patient',
      cell: (l) => (
        <div>
          <p className="font-medium text-slate-900">{l.name}</p>
          <a href={telLink(l.phone)} className="text-brand-700 hover:underline">
            {leadPhoneText(l.phone)}
          </a>
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (l) => (
        <div>
          <Badge tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Badge>
          {l.contactedAt && <p className="text-xs text-slate-500">Contacted {formatDate(l.contactedAt)}</p>}
        </div>
      ),
    },
    { header: 'Last step', cell: (l) => LEAD_STEP[l.step] },
    {
      header: 'Wants',
      cell: (l) => (
        <div>
          <p>{l.serviceType ? SERVICE_LABEL[l.serviceType] : '—'}</p>
          <p className="text-xs text-slate-500">
            {l.doctor?.name ?? l.department?.name ?? l.tests.map((t) => t.name).join(', ')}
          </p>
        </div>
      ),
    },
    {
      header: 'For',
      cell: (l) => (l.date ? `${formatDate(l.date)}${l.time ? `, ${formatTimeOfDay(l.time)}` : ''}` : '—'),
    },
    { header: 'Last active', cell: (l) => formatMoment(l.lastActivityAt) },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (l) => (
        <Button size="sm" variant="secondary" aria-label={`Open ${l.name}`} onClick={() => setOpenId(l.id)}>
          Open
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads / Incomplete bookings"
        description="People who started booking but have not paid yet. Call them to help; once they pay, they are marked as booked."
      />
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search name or phone"
        />
        <FilterSelect
          label="Not booked yet"
          value={get('status')}
          onChange={(v) => set({ status: v })}
          options={STATUS_OPTIONS}
        />
        <FilterSelect
          label="Every service"
          value={get('service')}
          onChange={(v) => set({ service: v })}
          options={SERVICE_OPTIONS}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No incomplete bookings here"
            description="They appear as soon as someone enters their name and contact number in the booking form."
          />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Patient', 'Status']}
            rowKey={(l) => l.id}
            minWidth={980}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="leads" />}
          />
        )}
      </QueryState>
      <LeadDetails lead={openId ? (listed ?? last) : null} onClose={() => setOpenId(null)} />
    </div>
  );
}
