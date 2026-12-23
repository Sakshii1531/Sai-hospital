import { Eye } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Badge, Button, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/lib/format';

import { useLabSamples, type LabSample, type SampleStatus } from '../../api';
import { SampleActions } from '../../components/SampleActions';
import { SampleDetailsDialog } from '../../components/SampleDetailsDialog';
import { SAMPLE_STATUS, SAMPLE_STATUS_OPTIONS } from '../../status';

/** Admin: every home-collected sample — receive at the lab, process, or reject and ask for a new one. */
export function SamplesPage() {
  const { page, get, set } = useListParams();
  const query = useLabSamples({
    page,
    limit: 30,
    status: orUndefined(get('status')) as SampleStatus | undefined,
    search: orUndefined(get('search')),
  });

  const [viewing, setViewing] = useState<LabSample | null>(null);

  const columns: Column<LabSample>[] = [
    {
      header: 'Sample',
      cell: (s) => (
        <div>
          <p className="font-mono text-[13px] font-semibold">{s.sampleCode}</p>
          <p className="text-xs text-slate-500">
            {s.sampleType}
            {s.attempt > 1 && ` · visit ${s.attempt}`}
          </p>
        </div>
      ),
    },
    {
      header: 'Booking',
      cell: (s) => (
        <Link to={`/admin/home-collections/${s.booking.id}`} className="text-brand-700 hover:underline">
          {s.booking.bookingNo}
        </Link>
      ),
    },
    {
      header: 'Patient',
      cell: (s) => (
        <span>
          {s.booking.patientName}, {s.booking.age} y, {s.booking.gender}
        </span>
      ),
    },
    { header: 'Tests', cell: (s) => <span className="text-slate-600">{s.tests.join(', ')}</span> },
    {
      header: 'Collected',
      cell: (s) =>
        s.collectedAt
          ? formatDate(s.collectedAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
          : '—',
    },
    {
      header: 'Status',
      cell: (s) => (
        <div className="space-y-0.5">
          <Badge tone={SAMPLE_STATUS[s.status].tone}>{SAMPLE_STATUS[s.status].label}</Badge>
          {s.replaced && <p className="text-xs text-slate-500">Replaced by a new sample</p>}
        </div>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (s) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={`View sample ${s.sampleCode}`}
            onClick={() => setViewing(s)}
          >
            <Eye className="size-3.5" aria-hidden="true" />
            View
          </Button>
          <SampleActions sample={s} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Collection samples"
        description="Receive, process or reject samples. Upload reports from each booking."
        actions={
          <Link to="/admin/home-collections" className="text-sm font-medium text-brand-700">
            Bookings
          </Link>
        }
      />
      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Sample code or booking no."
          maxLength={40}
        />
        <FilterSelect
          label="All statuses"
          value={get('status')}
          onChange={(status) => set({ status })}
          options={SAMPLE_STATUS_OPTIONS}
        />
      </div>
      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {({ items, meta }) => (
          <>
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Patient', 'Status']}
              rowKey={(s) => s.id}
              minWidth={1000}
              dimmed={query.isPlaceholderData}
            />
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="samples" />
            )}
          </>
        )}
      </QueryState>
      {viewing && (
        <SampleDetailsDialog
          // The list refreshes after an action: show the sample as it is now.
          sample={query.data?.items.find((x) => x.id === viewing.id) ?? viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
