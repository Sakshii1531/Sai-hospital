import { Clock3, Download, Eye, FileText, Lock, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { REPORT_ACCEPT, reportFileProblem } from '@/lib/files';
import { formatDate } from '@/lib/format';
import type { LabOrder } from '@/types/api';

import { useDownloadReport, useUploadReport } from '../api';
import { ReportViewer } from './ReportViewer';

/**
 * The lab's report cell: "View report" opens the file in the page, where a wrong file can be
 * replaced or deleted. Without a file yet: upload it straight away.
 */
function StaffReports({ order }: { order: LabOrder }) {
  const [viewing, setViewing] = useState(false);
  const upload = useUploadReport();
  const input = useRef<HTMLInputElement>(null);
  const [fileProblem, setFileProblem] = useState<string>();
  const count = order.reports.length;
  const latest = order.reports.at(-1);

  return (
    <div className="space-y-1.5">
      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button size="sm" variant="secondary" onClick={() => setViewing(true)}>
            <Eye className="size-4" aria-hidden="true" />
            View report{count > 1 ? `s (${count})` : ''}
          </Button>
          {latest && (
            <span className="text-xs text-slate-500">
              Uploaded {formatDate(latest.uploadedAt, { day: 'numeric', month: 'short' })}
            </span>
          )}
        </div>
      ) : (
        order.status !== 'cancelled' && (
          <>
            <input
              ref={input}
              type="file"
              accept={REPORT_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const problem = reportFileProblem(file);
                setFileProblem(problem);
                if (!problem) upload.mutate({ id: order.id, file });
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              isLoading={upload.isPending}
              onClick={() => input.current?.click()}
            >
              <Upload className="size-4" aria-hidden="true" />
              Upload report
            </Button>
          </>
        )
      )}
      {fileProblem && <Alert tone="error">{fileProblem}</Alert>}
      {upload.error && <Alert tone="error">{getErrorMessage(upload.error)}</Alert>}
      <ReportViewer order={order} open={viewing} onClose={() => setViewing(false)} />
    </div>
  );
}

/** Report files of an order. Admins can also upload and remove them. */
export function ReportList({ order, admin = false }: { order: LabOrder; admin?: boolean }) {
  if (admin) return <StaffReports order={order} />;
  return <PatientReports order={order} />;
}

/** The patient's report files: view in a new tab, or save to the device, once the order is paid. */
function PatientReports({ order }: { order: LabOrder }) {
  const download = useDownloadReport();
  const [viewing, setViewing] = useState<string | null>(null);

  if (order.reportsLocked) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
        <Lock className="size-4 shrink-0" aria-hidden="true" />
        Your report is ready. Pay for the order to view it.
      </p>
    );
  }

  if (order.reports.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-sm text-slate-500">
        <Clock3 className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
        {order.status === 'cancelled'
          ? 'No reports for this order'
          : 'Your report will appear here once it is ready'}
      </p>
    );
  }

  const error = download.error;
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {order.reports.map((r) => (
          <li key={r.id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <FileText className="size-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-900" title={r.fileName}>
                {r.fileName}
              </span>
              <span className="block text-xs text-slate-500">
                Uploaded {formatDate(r.uploadedAt, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </span>
            <span className="flex shrink-0 gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                aria-label={`View ${r.fileName}`}
                onClick={() => setViewing(r.id)}
              >
                <Eye className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">View</span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Download ${r.fileName}`}
                isLoading={download.isPending && download.variables.reportId === r.id}
                onClick={() => download.mutate({ id: order.id, reportId: r.id, fileName: r.fileName })}
              >
                <Download className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Download</span>
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      <ReportViewer
        order={order}
        readOnly
        initialReportId={viewing ?? undefined}
        open={viewing !== null}
        onClose={() => setViewing(null)}
      />
    </div>
  );
}
