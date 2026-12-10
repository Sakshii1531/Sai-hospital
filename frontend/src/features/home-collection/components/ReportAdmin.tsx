import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';

import { Alert, Button, Modal, TextAreaField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';

import { useRejectReport, useReleaseReport, useUploadHcReport, type HomeCollection, type HomeReport } from '../api';

const UPLOADABLE: HomeCollection['status'][] = ['at_lab', 'processing', 'recollection_required', 'partial_report', 'completed'];

/** Release a checked report to the patient, or send it back (kept for the record, never shown). */
export function ReportReleaseButtons({ report }: { report: Pick<HomeReport, 'id' | 'fileName' | 'status'> }) {
  const release = useReleaseReport();
  const reject = useRejectReport();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  if (report.status !== 'uploaded') return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      <Button size="sm" isLoading={release.isPending} onClick={() => release.mutate(report.id)}>
        Release to patient
      </Button>
      <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setRejecting(true)}>
        Remove
      </Button>
      {release.isError && <span className="w-full text-right text-xs text-red-700">{getErrorMessage(release.error)}</span>}
      {rejecting && (
        <Modal open onClose={() => setRejecting(false)} title={`Remove ${report.fileName}`}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              reject.mutate({ id: report.id, note: note.trim() }, { onSuccess: () => setRejecting(false) });
            }}
          >
            {reject.isError && <Alert tone="error">{getErrorMessage(reject.error)}</Alert>}
            <TextAreaField label="What's wrong?" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="text-xs text-slate-500">The file is kept for the record but never shown to the patient. Upload a corrected one.</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRejecting(false)}>
                Back
              </Button>
              <Button type="submit" variant="danger" disabled={note.trim().length < 3} isLoading={reject.isPending}>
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

  if (!UPLOADABLE.includes(b.status)) return <p className="text-sm text-slate-500">Reports can be added once the samples are at the lab.</p>;
  if (open.length === 0) return null;

  return (
    <form
      className="space-y-3 rounded-lg border border-dashed border-slate-300 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!picked || tests.length === 0) return;
        upload.mutate(
          { id: b.id, file: picked, testIds: tests },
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
              onChange={(e) => setTests(e.target.checked ? [...tests, i.testId] : tests.filter((t) => t !== i.testId))}
            />
            {i.name}
          </label>
        ))}
      </fieldset>
      <input
        ref={file}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        onChange={(e) => setPicked(e.target.files?.[0] ?? null)}
        className="block text-sm"
      />
      <Button type="submit" size="sm" disabled={!picked || tests.length === 0} isLoading={upload.isPending}>
        <Upload className="size-4" aria-hidden="true" />
        Upload report
      </Button>
      <p className="text-xs text-slate-500">The patient sees a report only after you release it.</p>
    </form>
  );
}
