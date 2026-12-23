import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, TextAreaField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { REPORT_ACCEPT, reportFileProblem } from '@/lib/files';
import { requiredReason } from '@/lib/schemas';

import {
  useRejectReport,
  useReleaseReport,
  useUploadHcReport,
  type HomeCollection,
  type HomeReport,
} from '../api';

const UPLOADABLE: HomeCollection['status'][] = [
  'at_lab',
  'processing',
  'recollection_required',
  'partial_report',
  'completed',
];

const rejectSchema = z.object({ note: requiredReason });
const uploadSchema = z.object({
  testIds: z.array(z.string()).min(1, 'Choose the tests this report covers'),
  file: z.instanceof(File, { error: 'Choose the report file' }).superRefine((file, ctx) => {
    const problem = reportFileProblem(file);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  }),
});

/** Release a checked report to the patient, or send it back (kept for the record, never shown). */
export function ReportReleaseButtons({ report }: { report: Pick<HomeReport, 'id' | 'fileName' | 'status'> }) {
  const release = useReleaseReport();
  const reject = useRejectReport();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const { errors, validate } = useFieldErrors(rejectSchema, { note });
  if (report.status !== 'uploaded') return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button size="sm" isLoading={release.isPending} onClick={() => release.mutate(report.id)}>
        Release to patient
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-red-700 hover:bg-red-50"
        onClick={() => setRejecting(true)}
      >
        Remove
      </Button>
      {release.isError && (
        <span className="w-full text-right text-xs text-red-700">{getErrorMessage(release.error)}</span>
      )}
      {rejecting && (
        <Modal open onClose={() => setRejecting(false)} title={`Remove ${report.fileName}`}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const data = validate();
              if (!data) return;
              reject.mutate({ id: report.id, note: data.note }, { onSuccess: () => setRejecting(false) });
            }}
          >
            {reject.isError && <Alert tone="error">{getErrorMessage(reject.error)}</Alert>}
            <TextAreaField
              label="What's wrong?"
              rows={3}
              error={errors.note}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="text-xs text-slate-500">
              The file is kept for the record but never shown to the patient. Upload a corrected one.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRejecting(false)}>
                Back
              </Button>
              <Button type="submit" variant="danger" isLoading={reject.isPending}>
                Remove report
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** Upload a report file for some of the booking's tests. */
export function UploadReport({ booking: b }: { booking: HomeCollection }) {
  const upload = useUploadHcReport();
  const file = useRef<HTMLInputElement>(null);
  // Tests that already have a live (not removed) report can't get a second one.
  const covered = new Set(b.reports.filter((r) => r.status !== 'rejected').flatMap((r) => r.testIds));
  const open = b.items.filter((i) => !covered.has(i.testId));
  const [tests, setTests] = useState<string[]>([]);
  const [picked, setPicked] = useState<File | null>(null);
  const { errors, validate } = useFieldErrors(uploadSchema, { testIds: tests, file: picked });

  if (!UPLOADABLE.includes(b.status))
    return <p className="text-sm text-slate-500">Reports can be added once the samples are at the lab.</p>;
  if (open.length === 0) return null;

  return (
    <form
      className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = validate();
        if (!data) return;
        upload.mutate(
          { id: b.id, ...data },
          {
            onSuccess: () => {
              setTests([]);
              setPicked(null);
              if (file.current) file.current.value = '';
            },
          },
        );
      }}
    >
      {upload.isError && <Alert tone="error">{getErrorMessage(upload.error)}</Alert>}
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium text-slate-700">Upload a report for</legend>
        {open.map((i) => (
          <label key={i.testId} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={tests.includes(i.testId)}
              onChange={(e) =>
                setTests(e.target.checked ? [...tests, i.testId] : tests.filter((t) => t !== i.testId))
              }
            />
            {i.name}
          </label>
        ))}
        {errors.testIds && <p className="text-sm text-red-600">{errors.testIds}</p>}
      </fieldset>
      <input
        ref={file}
        type="file"
        accept={REPORT_ACCEPT}
        aria-label="Report file"
        aria-invalid={errors.file ? true : undefined}
        onChange={(e) => setPicked(e.target.files?.[0] ?? null)}
        className="block text-sm"
      />
      {errors.file && <p className="text-sm text-red-600">{errors.file}</p>}
      <Button type="submit" size="sm" isLoading={upload.isPending}>
        <Upload className="size-4" aria-hidden="true" />
        Upload report
      </Button>
      <p className="text-xs text-slate-500">The patient sees a report only after you release it.</p>
    </form>
  );
}
