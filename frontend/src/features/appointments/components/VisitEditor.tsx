import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { Alert, Button, Switch, TextAreaField } from '@/components/ui';
import {
  PRESCRIPTION_EDIT_HOURS,
  prescriptionDefaults,
  prescriptionFormSchema,
  PrescriptionFields,
  type PrescriptionFormOutput,
} from '@/features/teleconsult';
import type { Visit } from '@/types/api';

export interface VisitInput {
  notes: string;
  prescription?: PrescriptionFormOutput;
}

/**
 * What the doctor writes about a hospital visit: the prescription (optional until one is saved) and
 * private notes. `actions` are the ways to submit it, the last one being the main one.
 */
export function VisitEditor({
  saved,
  savedNotes = '',
  symptoms = '',
  branchId,
  actions,
  pending,
  error,
  onCancel,
  onDirty,
}: {
  saved?: Visit['prescription'];
  savedNotes?: string;
  /** What the patient wrote when booking, to start the complaints from. */
  symptoms?: string;
  /** Where the visit is: the tests offered to prescribe are that branch's. */
  branchId: string;
  actions: Array<{ label: string; icon?: ReactNode; run: (input: VisitInput) => void }>;
  pending: boolean;
  error?: string | null;
  onCancel: () => void;
  /** Told whether something typed would be lost by closing. */
  onDirty?: (dirty: boolean) => void;
}) {
  const [prescribing, setPrescribing] = useState(true);
  const [notes, setNotes] = useState(savedNotes);
  const form = useForm({
    resolver: zodResolver(prescriptionFormSchema),
    defaultValues: prescriptionDefaults(saved ?? undefined, symptoms),
  });
  const dirty = form.formState.isDirty || notes !== savedNotes;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  const submit = (run: (input: VisitInput) => void) => {
    if (!prescribing) return run({ notes: notes.trim() });
    void form.handleSubmit((prescription) => run({ notes: notes.trim(), prescription }))();
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(actions.at(-1)!.run);
      }}
    >
      {!saved && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3.5 py-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Write a prescription</p>
            <p className="text-xs text-slate-500">
              {prescribing
                ? 'The patient can view and download it in the app.'
                : `The visit is finished without one. You can still add it for ${PRESCRIPTION_EDIT_HOURS} hours.`}
            </p>
          </div>
          <Switch checked={prescribing} onChange={setPrescribing} label="Write a prescription" />
        </div>
      )}
      {prescribing && <PrescriptionFields form={form} branchId={branchId} />}
      <TextAreaField
        label="Private notes (optional)"
        hint="Only you can see these, not the patient or the front desk."
        rows={2}
        maxLength={4000}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        {actions.map(({ label, icon, run }, i) => {
          const main = i === actions.length - 1;
          return (
            <Button
              key={label}
              type={main ? 'submit' : 'button'}
              variant={main ? 'primary' : 'secondary'}
              disabled={pending}
              isLoading={main && pending}
              onClick={main ? undefined : () => submit(run)}
            >
              {icon}
              {label}
            </Button>
          );
        })}
      </div>
    </form>
  );
}
