import { Download, ExternalLink, FilePlus2, FileText, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Alert, Button, Modal, Spinner } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { REPORT_ACCEPT, reportFileProblem } from '@/lib/files';
import { formatMoment } from '@/lib/format';
import type { LabOrder } from '@/types/api';

import { useRemoveReport, useReportFile, useUploadReport } from '../api';

type Report = LabOrder['reports'][number];

const sizeOf = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** A blob as a page-local URL, freed when it changes or the viewer closes. */
function useObjectUrl(blob: Blob | undefined) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : undefined), [blob]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}

/**
 * Report viewer: shows the uploaded file (PDF or image) in the page. For the lab, a wrong file can
 * be replaced by the right one (the new file is uploaded first, so the patient never loses the
 * report in between), removed, or joined by another file. Patients (`readOnly`) only view and save.
 */
export function ReportViewer({
  order,
  open,
  onClose,
  readOnly = false,
  initialReportId,
}: {
  order: LabOrder;
  open: boolean;
  onClose: () => void;
  readOnly?: boolean;
  /** The file to show first; the first one when not given. */
  initialReportId?: string;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Report · ${order.orderNo} · ${order.forMember?.name ?? order.patient.name}`}
    >
      {open && <Viewer order={order} readOnly={readOnly} initialReportId={initialReportId} />}
    </Modal>
  );
}

function Viewer({
  order,
  readOnly,
  initialReportId,
}: {
  order: LabOrder;
  readOnly: boolean;
  initialReportId?: string;
}) {
  const reports = order.reports;
  const [selectedId, setSelectedId] = useState(initialReportId ?? reports[0]?.id);
  // After a removal (or replacement) the shown file may be gone: fall back to one that is there.
  const shown: Report | undefined = reports.find((r) => r.id === selectedId) ?? reports[0];
  const file = useReportFile(shown ? { id: order.id, reportId: shown.id } : null);
  const url = useObjectUrl(file.data);
  const upload = useUploadReport();
  const remove = useRemoveReport();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'replace' | 'add'>('add');
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<string>();
  const busy = upload.isPending || remove.isPending;
  const error = upload.error ?? remove.error;
  const canChange = !readOnly && order.status !== 'cancelled';

  const pick = (next: 'replace' | 'add') => {
    setMode(next);
    setDone(undefined);
    input.current?.click();
  };

  const onFile = async (picked: File) => {
    const issue = reportFileProblem(picked);
    setProblem(issue);
    if (issue) return;
    const replacing = mode === 'replace' ? shown : undefined;
    const updated = await upload.mutateAsync({ id: order.id, file: picked });
    if (replacing) await remove.mutateAsync({ id: order.id, reportId: replacing.id });
    setSelectedId(updated.reports.at(-1)?.id);
    setDone(replacing ? `Replaced with ${picked.name}.` : `${picked.name} added.`);
  };

  const onRemove = (r: Report) => {
    const last = reports.length === 1;
    const question = last
      ? `Delete ${r.fileName}? It is the only file, so the patient will no longer have a report until you upload the right one.`
      : `Delete ${r.fileName}? The patient will no longer see it.`;
    if (!window.confirm(question)) return;
    setDone(undefined);
    remove.mutate({ id: order.id, reportId: r.id }, { onSuccess: () => setDone(`${r.fileName} deleted.`) });
  };

  return (
    <div className="space-y-4">
      <input
        ref={input}
        type="file"
        accept={REPORT_ACCEPT}
        className="hidden"
        data-testid="report-file-input"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void onFile(picked).catch(() => undefined);
        }}
      />

      {reports.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Report files">
          {reports.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={r.id === shown?.id}
              onClick={() => setSelectedId(r.id)}
              className={cn(
                'inline-flex max-w-64 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm',
                r.id === shown?.id
                  ? 'border-brand-300 bg-brand-50 font-medium text-brand-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              <FileText className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{r.fileName}</span>
            </button>
          ))}
        </div>
      )}

      {shown ? (
        <>
          <div className="flex h-[60vh] min-h-72 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {file.isPending ? (
              <Spinner />
            ) : file.isError ? (
              <div className="max-w-sm p-4">
                <Alert tone="error">{getErrorMessage(file.error)}</Alert>
              </div>
            ) : url && shown.mimeType === 'application/pdf' ? (
              <iframe src={url} title={shown.fileName} className="size-full bg-white" />
            ) : url ? (
              <img src={url} alt={shown.fileName} className="max-h-full max-w-full object-contain" />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{shown.fileName}</p>
              <p className="text-xs text-slate-500">
                Uploaded {formatMoment(shown.uploadedAt)} · {sizeOf(shown.size)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {url && (
                <>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    Open
                  </a>
                  <a
                    href={url}
                    download={shown.fileName}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Download className="size-4" aria-hidden="true" />
                    Download
                  </a>
                </>
              )}
            </div>
          </div>

          {canChange && (
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Wrong file? Replace it with the right one, or delete it.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-700 hover:bg-red-50"
                  disabled={busy}
                  onClick={() => onRemove(shown)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Delete
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => pick('add')}>
                  <FilePlus2 className="size-4" aria-hidden="true" />
                  Add another file
                </Button>
                <Button
                  size="sm"
                  isLoading={busy && mode === 'replace'}
                  disabled={busy}
                  onClick={() => pick('replace')}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Replace file
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
          <FileText className="size-8 text-slate-300" aria-hidden="true" />
          <div>
            <p className="font-medium text-slate-800">No report uploaded</p>
            <p className="text-sm text-slate-500">
              {readOnly
                ? 'Your report will appear here once it is ready.'
                : 'Upload the right report as a PDF, JPG or PNG.'}
            </p>
          </div>
          {canChange && (
            <Button isLoading={busy} onClick={() => pick('add')}>
              <Upload className="size-4" aria-hidden="true" />
              Upload report
            </Button>
          )}
        </div>
      )}

      {done && <Alert tone="success">{done}</Alert>}
      {problem && <Alert tone="error">{problem}</Alert>}
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
    </div>
  );
}
