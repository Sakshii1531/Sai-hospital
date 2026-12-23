import { useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, SelectField, Switch, TextAreaField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';

import { useRejectSample, useSampleStatus, type RejectionReason, type SampleStatus } from '../api';
import { REJECTION_REASON } from '../status';

/** The next step the lab can take for a sample (mirrors the API). Reports move it to "report generated". */
const NEXT: Partial<
  Record<SampleStatus, { status: 'received' | 'processing' | 'processing_completed'; label: string }>
> = {
  collected: { status: 'received', label: 'Receive' },
  received: { status: 'processing', label: 'Start processing' },
  processing: { status: 'processing_completed', label: 'Mark processed' },
};
const REJECTABLE: SampleStatus[] = ['collected', 'received', 'processing', 'processing_completed'];

type Sample = { id: string; sampleCode: string; status: SampleStatus; replaced: boolean };

const rejectSchema = z
  .object({ reason: z.string().min(1, 'Choose the reason'), note: z.string().trim().max(300) })
  .refine((v) => v.reason !== 'other' || v.note.length >= 3, {
    path: ['note'],
    message: 'Say what was wrong',
  });

function RejectDialog({ sample, onClose }: { sample: Sample; onClose: () => void }) {
  const reject = useRejectSample();
  const [reason, setReason] = useState<RejectionReason | ''>('');
  const [note, setNote] = useState('');
  const [recollect, setRecollect] = useState(true);
  const { errors, validate } = useFieldErrors(rejectSchema, { reason, note });
  return (
    <Modal open onClose={onClose} title={`Reject sample ${sample.sampleCode}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!validate() || !reason) return;
          reject.mutate(
            { id: sample.id, reason, recollect, ...(note.trim() && { note: note.trim() }) },
            { onSuccess: onClose },
          );
        }}
      >
        {reject.isError && <Alert tone="error">{getErrorMessage(reject.error)}</Alert>}
        <SelectField
          label="Reason"
          placeholder="Choose"
          value={reason}
          onChange={(e) => setReason(e.target.value as RejectionReason)}
          error={errors.reason}
          options={Object.entries(REJECTION_REASON).map(([value, label]) => ({ value, label }))}
        />
        <TextAreaField
          label={reason === 'other' ? 'Note' : 'Note (optional)'}
          rows={2}
          error={errors.note}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Switch checked={recollect} onChange={setRecollect} label="Ask for a new sample (free re-visit)" />
        {!recollect && (
          <p className="text-xs text-slate-500">
            Without recollection, this sample's tests are dropped from the booking; refund them from the
            booking page.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" variant="danger" isLoading={reject.isPending}>
            Reject sample
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Admin buttons for one sample at the lab: its next step, and reject. */
export function SampleActions({ sample }: { sample: Sample }) {
  const move = useSampleStatus();
  const [rejecting, setRejecting] = useState(false);
  if (sample.replaced) return null;
  const next = NEXT[sample.status];
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {next && (
        <Button
          size="sm"
          isLoading={move.isPending}
          onClick={() => move.mutate({ id: sample.id, status: next.status })}
        >
          {next.label}
        </Button>
      )}
      {REJECTABLE.includes(sample.status) && (
        <Button
          size="sm"
          variant="ghost"
          className="text-red-700 hover:bg-red-50"
          onClick={() => setRejecting(true)}
        >
          Reject
        </Button>
      )}
      {move.isError && <span className="text-xs text-red-700">{getErrorMessage(move.error)}</span>}
      {rejecting && <RejectDialog sample={sample} onClose={() => setRejecting(false)} />}
    </div>
  );
}
