import { FileText, Lock, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, Badge, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { REPORT_ACCEPT, reportFileProblem } from '@/lib/files';
import { formatDate } from '@/lib/format';
import type { LabOrder } from '@/types/api';

import { useOpenReport, useRemoveReport, useUploadReport } from '../api';

/** Report files of an order. Admins can also upload and remove them. */
export function ReportList({ order, admin = false }: { order: LabOrder; admin?: boolean }) {
  const open = useOpenReport();
  const upload = useUploadReport();
  const remove = useRemoveReport();
  const input = useRef<HTMLInputElement>(null);
  const [fileProblem, setFileProblem] = useState<string>();
  const error = open.error ?? upload.error ?? remove.error;

  if (order.reportsLocked) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <Lock className="size-4 text-slate-500" aria-hidden="true" />
        Your report is ready. Pay for the order to view it.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {order.reports.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            isLoading={open.isPending && open.variables.reportId === r.id}
            onClick={() => open.mutate({ id: order.id, reportId: r.id })}
          >
            <FileText className="size-4" aria-hidden="true" />
            {r.fileName}
          </Button>
          <span className="text-xs text-slate-500">
            {formatDate(r.uploadedAt, { day: 'numeric', month: 'short' })}
          </span>
          {admin && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${r.fileName}`}
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Remove ${r.fileName}? The patient will no longer see it.`))
                  remove.mutate({ id: order.id, reportId: r.id });
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      ))}
      {admin && order.status !== 'cancelled' && (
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
            variant={order.reports.length ? 'ghost' : 'secondary'}
            isLoading={upload.isPending}
            onClick={() => input.current?.click()}
          >
            <Upload className="size-4" aria-hidden="true" />
            {order.reports.length ? 'Add file' : 'Upload report'}
          </Button>
        </>
      )}
      {!admin && order.reports.length === 0 && order.status !== 'cancelled' && (
        <Badge tone="neutral">Report not ready yet</Badge>
      )}
      {fileProblem && <Alert tone="error">{fileProblem}</Alert>}
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
    </div>
  );
}
