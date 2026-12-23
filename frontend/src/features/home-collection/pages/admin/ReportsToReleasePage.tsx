import { Link } from 'react-router';

import { DataTable, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { PageHeader } from '@/components/ui';
import { formatDate } from '@/lib/format';

import { useReportQueue, type ReportQueueItem } from '../../api';
import { ReportReleaseButtons } from '../../components/ReportAdmin';

/** Admin: uploaded reports waiting to be checked and released to the patient. */
export function ReportsToReleasePage() {
  const query = useReportQueue();

  const columns: Column<ReportQueueItem>[] = [
    {
      header: 'Booking',
      cell: (r) => (
        <Link to={`/admin/home-collections/${r.booking.id}`} className="text-brand-700 hover:underline">
          {r.booking.bookingNo}
        </Link>
      ),
    },
    { header: 'Patient', cell: (r) => r.booking.patientName },
    {
      header: 'Report',
      cell: (r) => (
        <div>
          <p className="font-medium">{r.fileName}</p>
          <p className="text-xs text-slate-500">{r.tests.join(', ')}</p>
        </div>
      ),
    },
    {
      header: 'Uploaded',
      cell: (r) => (
        <div className="text-xs">
          <p>
            {formatDate(r.uploadedAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </p>
          {r.uploadedBy && <p className="text-slate-500">{r.uploadedBy}</p>}
        </div>
      ),
    },
    { header: 'Actions', cell: (r) => <ReportReleaseButtons report={r} />, className: 'text-right' },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports to release"
        description="Check each uploaded report, then release it: the patient is notified and can download it."
        actions={
          <Link to="/admin/home-collections" className="text-sm font-medium text-brand-700">
            Bookings
          </Link>
        }
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState title="No reports waiting" />}
      >
        {(items) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Patient', 'Report']}
            rowKey={(r) => r.id}
          />
        )}
      </QueryState>
    </div>
  );
}
