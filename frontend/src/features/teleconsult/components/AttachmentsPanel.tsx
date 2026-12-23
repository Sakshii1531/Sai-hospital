import { FileText, Paperclip, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { REPORT_ACCEPT, reportFileProblem } from '@/lib/files';
import type { Consultation } from '@/types/api';

import { useOpenAttachment, useRemoveAttachment, useUploadAttachment } from '../api';
import { formatBytes } from '../status';

export const MAX_ATTACHMENTS = 5;

/** Previous prescriptions and reports: the patient adds and removes them; the doctor opens them. */
export function AttachmentsPanel({
  consultation: c,
  editable,
}: {
  consultation: Consultation;
  editable: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadAttachment();
  const remove = useRemoveAttachment();
  const open = useOpenAttachment();
  const full = c.attachments.length >= MAX_ATTACHMENTS;
  const [fileProblem, setFileProblem] = useState<string>();
  const error = upload.error ?? remove.error ?? open.error;

  return (
    <div className="space-y-3">
      {c.attachments.length ? (
        <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {c.attachments.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <FileText className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left font-medium text-brand-700 hover:underline"
                onClick={() => open.mutate({ id: c.id, attachmentId: f.id })}
              >
                {f.fileName}
              </button>
              <span className="shrink-0 text-xs text-slate-500">{formatBytes(f.size)}</span>
              {editable && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${f.fileName}`}
                  isLoading={remove.isPending && remove.variables.attachmentId === f.id}
                  onClick={() => {
                    if (window.confirm(`Remove ${f.fileName}?`))
                      remove.mutate({ id: c.id, attachmentId: f.id });
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Paperclip className="size-4" aria-hidden="true" />
          No documents uploaded.
        </p>
      )}
      {editable && (
        <div>
          <input
            ref={input}
            type="file"
            accept={REPORT_ACCEPT}
            className="sr-only"
            aria-label="Upload a document"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const problem = reportFileProblem(file);
              setFileProblem(problem);
              if (!problem) upload.mutate({ id: c.id, file });
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={full}
            isLoading={upload.isPending}
            onClick={() => input.current?.click()}
          >
            <Upload className="size-4" aria-hidden="true" />
            Upload prescription or report
          </Button>
          <p className="mt-1 text-xs text-slate-500">
            PDF, JPG or PNG · up to {MAX_ATTACHMENTS} files{full && ' (limit reached)'}
          </p>
        </div>
      )}
      {fileProblem && <Alert tone="error">{fileProblem}</Alert>}
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
    </div>
  );
}
