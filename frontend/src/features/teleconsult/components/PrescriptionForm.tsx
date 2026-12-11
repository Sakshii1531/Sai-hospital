import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';

import { Alert, Button, TextAreaField, TextField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import { hospitalToday } from '@/lib/hospital-date';
import type { Prescription } from '@/types/api';

import { useSavePrescription } from '../api';
import {
  EMPTY_MEDICINE,
  EMPTY_TEST,
  prescriptionDefaults,
  prescriptionFormSchema,
} from './prescription-form-schema';

const cell =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none aria-invalid:border-red-500';

/** The doctor writes (or revises) the digital prescription. Saving notifies the patient. */
export function PrescriptionForm({
  consultationId,
  saved,
  symptoms,
  onSaved,
}: {
  consultationId: string;
  saved?: Prescription;
  symptoms: string;
  onSaved?: () => void;
}) {
  const save = useSavePrescription();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(prescriptionFormSchema), defaultValues: prescriptionDefaults(saved, symptoms) });
  const medicines = useFieldArray({ control, name: 'medicines' });
  const tests = useFieldArray({ control, name: 'tests' });

  const onSubmit = handleSubmit((values) =>
    save.mutate(
      { id: consultationId, ...values },
      { onSuccess: () => onSaved?.(), onError: (e) => applyServerErrors(e, setError) },
    ),
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <TextAreaField label="Diagnosis" rows={2} error={errors.diagnosis?.message} {...register('diagnosis')} />
      <TextAreaField label="Complaints" rows={2} error={errors.complaints?.message} {...register('complaints')} />

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-700">Medicines</legend>
        {medicines.fields.length === 0 && <p className="text-sm text-slate-500">No medicines.</p>}
        {medicines.fields.map((field, i) => {
          const e = errors.medicines?.[i];
          return (
            <div key={field.id} className="space-y-1 rounded-lg bg-slate-50 p-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <input placeholder="Medicine" aria-label="Medicine" aria-invalid={Boolean(e?.name)} className={cell} {...register(`medicines.${i}.name`)} />
                <input placeholder="Dosage (500 mg)" aria-label="Dosage" aria-invalid={Boolean(e?.dosage)} className={cell} {...register(`medicines.${i}.dosage`)} />
                <input placeholder="1-0-1 after food" aria-label="Frequency" aria-invalid={Boolean(e?.frequency)} className={cell} {...register(`medicines.${i}.frequency`)} />
                <input placeholder="5 days" aria-label="Duration" aria-invalid={Boolean(e?.duration)} className={cell} {...register(`medicines.${i}.duration`)} />
                <Button variant="ghost" size="sm" aria-label="Remove medicine" onClick={() => medicines.remove(i)}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <input placeholder="Instructions (optional)" aria-label="Instructions" className={cell} {...register(`medicines.${i}.instructions`)} />
              {e && (
                <p className="text-xs text-red-600">
                  Fill in: {[e.name, e.dosage, e.frequency, e.duration].filter(Boolean).map((x) => x!.message).join(', ')}
                </p>
              )}
            </div>
          );
        })}
        <Button variant="secondary" size="sm" disabled={medicines.fields.length >= 30} onClick={() => medicines.append(EMPTY_MEDICINE)}>
          <Plus className="size-4" aria-hidden="true" />
          Add medicine
        </Button>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-700">Tests</legend>
        {tests.fields.length === 0 && <p className="text-sm text-slate-500">No tests.</p>}
        {tests.fields.map((field, i) => (
          <div key={field.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <input placeholder="Test (CBC)" aria-label="Test" aria-invalid={Boolean(errors.tests?.[i]?.name)} className={cell} {...register(`tests.${i}.name`)} />
            <input placeholder="Instructions (fasting)" aria-label="Test instructions" className={cell} {...register(`tests.${i}.instructions`)} />
            <Button variant="ghost" size="sm" aria-label="Remove test" onClick={() => tests.remove(i)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button variant="secondary" size="sm" disabled={tests.fields.length >= 30} onClick={() => tests.append(EMPTY_TEST)}>
          <Plus className="size-4" aria-hidden="true" />
          Add test
        </Button>
      </fieldset>

      <TextAreaField label="Advice" rows={3} error={errors.advice?.message} {...register('advice')} />
      <TextField
        label="Follow-up date (optional)"
        type="date"
        min={hospitalToday()}
        error={errors.followUpDate?.message}
        {...register('followUpDate')}
      />

      {save.isError && <Alert tone="error">{getErrorMessage(save.error)}</Alert>}
      {save.isSuccess && !save.isPending && <Alert tone="success">Prescription saved and shared with the patient.</Alert>}
      <div className="flex justify-end">
        <Button type="submit" isLoading={save.isPending}>
          {saved ? 'Update prescription' : 'Save prescription'}
        </Button>
      </div>
    </form>
  );
}
