import { Eye, Settings } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Button, buttonStyles, Modal, PageHeader, SegmentedTabs } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { useDoctorOptions } from '@/features/doctors';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate, formatTimeOfDay } from '@/lib/format';

import { useHomeVisit, useHomeVisits, type HomeVisit, type HomeVisitStatus } from '../../api';
import { StaffActions } from '../../components/StaffActions';
import { HOME_VISIT_STATUS } from '../../labels';
import { HomeVisitStatusBadge } from '../../status';
import { HomeVisitDetails } from './AdminHomeVisitPage';

const VIEWS = [
  { value: 'open', label: 'To do & under way' },
  { value: 'all', label: 'All' },
] as const;

const STATUS_OPTIONS = (Object.keys(HOME_VISIT_STATUS) as HomeVisitStatus[]).map((value) => ({
  value,
  label: HOME_VISIT_STATUS[value].label,
}));

/**
 * The Home visits queue: apart from the clinic's live queue and the front desk. Staff see every
 * visit (confirm routes, move, cancel); a doctor sees their own and runs them, from "on the way"
 * to "done" with the patient's code at the door.
 */
export function HomeVisitsQueuePage() {
  const { get, set, page } = useListParams();
  const { canAny, can } = usePermissions();
  const seeAll = canAny('home_visits.view', 'home_visits.manage');
  const view = get('view') === 'all' ? 'all' : 'open';
  const status = (get('status') || undefined) as HomeVisitStatus | undefined;
  const date = get('date') || undefined;
  const doctorId = get('doctorId') || undefined;
  const doctors = useDoctorOptions();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const detail = useHomeVisit(viewingId ?? '', { enabled: Boolean(viewingId) });
  const query = useHomeVisits({
    page,
    limit: 20,
    view,
    ...(status && { status }),
    ...(date && { date }),
    ...(seeAll && doctorId && { doctorId }),
  });

  const columns: Column<HomeVisit>[] = [
    {
      header: 'Visit',
      cell: (v) => (
        <button
          type="button"
          onClick={() => setViewingId(v.id)}
          className="whitespace-nowrap font-mono text-xs font-medium text-brand-700 hover:underline"
        >
          {v.visitNo}
        </button>
      ),
    },
    {
      header: 'Patient',
      cell: (v) => (
        <div>
          <p className="font-medium text-slate-900">{v.patient.name}</p>
          <p className="text-xs text-slate-500">{v.contactPhone}</p>
        </div>
      ),
    },
    {
      header: 'When',
      cell: (v) => (
        <div className="whitespace-nowrap">
          <p className="font-medium text-slate-900">
            {formatDate(v.date, { weekday: 'short', day: 'numeric', month: 'short' })}
          </p>
          <p className="text-xs text-slate-500">{formatTimeOfDay(v.time)}</p>
        </div>
      ),
    },
    {
      header: 'Doctor',
      cell: (v) => <span className="whitespace-nowrap text-slate-700">{v.doctor.name}</span>,
    },
    {
      header: 'Status',
      cell: (v) => <HomeVisitStatusBadge visit={v} />,
    },
    {
      header: 'Actions',
      cell: (v) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setViewingId(v.id)}
            aria-label={`View ${v.patient.name}'s home visit`}
          >
            <Eye className="size-4" aria-hidden="true" />
            View
          </Button>
          <StaffActions visit={v} compact />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Home visits"
        description={
          seeAll
            ? 'Doctor visits at patients’ homes: confirm routes and follow each visit.'
            : 'Your visits at patients’ homes.'
        }
        actions={
          can('home_visits.manage') && (
            <Link to="/admin/home-visits/settings" className={buttonStyles({ variant: 'secondary' })}>
              <Settings className="size-4" aria-hidden="true" />
              Settings
            </Link>
          )
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedTabs
          label="Which visits"
          tabs={VIEWS}
          value={view}
          onChange={(v) => set({ view: v === 'open' ? undefined : v })}
        />
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-slate-600">Date</span>
          <input
            type="date"
            value={date ?? ''}
            onChange={(e) => set({ date: e.target.value || undefined })}
            className="h-9 rounded-lg border border-slate-300 px-2 text-sm"
          />
        </label>
        <FilterSelect
          label="Any status"
          value={status ?? ''}
          onChange={(v) => set({ status: v || undefined })}
          options={STATUS_OPTIONS}
        />
        {seeAll && (
          <FilterSelect
            label="All doctors"
            value={doctorId ?? ''}
            onChange={(v) => set({ doctorId: v || undefined })}
            options={doctors}
          />
        )}
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No home visits here"
            description="Booked home visits show up here, never in the front desk queue."
          />
        }
      >
        {({ items, meta }) => (
          <>
            <DataTable
              columns={columns}
              rows={items}
              rowKey={(v) => v.id}
              minWidth={960}
              dimmed={query.isPlaceholderData}
            />
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="visits" />
            )}
          </>
        )}
      </QueryState>

      <Modal open={Boolean(viewingId)} onClose={() => setViewingId(null)} title="Home visit" size="lg">
        {viewingId && (
          <QueryState query={detail}>
            {(v) => (
              <div className="space-y-4">
                <HomeVisitDetails visit={v} />
              </div>
            )}
          </QueryState>
        )}
      </Modal>
    </div>
  );
}
