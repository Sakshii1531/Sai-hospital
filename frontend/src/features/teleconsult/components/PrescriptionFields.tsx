import { Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form';

import { Button, DateField, TextAreaField } from '@/components/ui';
import { hospitalToday } from '@/lib/hospital-date';

import {
  EMPTY_MEDICINE,
  EMPTY_TEST,
  type PrescriptionFormOutput,
  type PrescriptionFormValues,
} from './prescription-form-schema';
import { TestPicker } from './TestPicker';

const cell =
  'h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none aria-invalid:border-red-500';

/** The prescription's fields, for any form around them: a video consultation's or a hospital visit's. */
export function PrescriptionFields({
  form,
  branchId,
}: {
  form: UseFormReturn<PrescriptionFormValues, unknown, PrescriptionFormOutput>;
  branchId: string;
}) {
  const {
    register,
    control,
    setValue,
    formState: { errors, isSubmitted },
  } = form;
  const medicines = useFieldArray({ control, name: 'medicines' });
  const tests = useFieldArray({ control, name: 'tests' });
  const testValues = useWatch({ control, name: 'tests' });

  return (
    <div className="space-y-4">
      <TextAreaField
        label="Diagnosis"
        rows={2}
        maxLength={1000}
        error={errors.diagnosis?.message}
        {...register('diagnosis')}
      />
      <TextAreaField
        label="Complaints (optional)"
        rows={2}
        maxLength={1000}
        error={errors.complaints?.message}
        {...register('complaints')}
      />

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-700">Medicines</legend>
        {medicines.fields.length === 0 && <p className="text-sm text-slate-500">No medicines.</p>}
        {medicines.fields.map((field, i) => {
          const e = errors.medicines?.[i];
          return (
            <div key={field.id} className="space-y-1 rounded-lg bg-slate-50 p-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <input
                  placeholder="Medicine"
                  aria-label="Medicine"
                  maxLength={150}
                  aria-invalid={Boolean(e?.name)}
                  className={cell}
                  {...register(`medicines.${i}.name`)}
                />
                <input
                  placeholder="Dosage (500 mg)"
                  aria-label="Dosage"
                  maxLength={100}
                  aria-invalid={Boolean(e?.dosage)}
                  className={cell}
                  {...register(`medicines.${i}.dosage`)}
                />
                <input
                  placeholder="1-0-1 after food"
                  aria-label="Frequency"
                  maxLength={100}
                  aria-invalid={Boolean(e?.frequency)}
                  className={cell}
                  {...register(`medicines.${i}.frequency`)}
                />
                <input
                  placeholder="5 days"
                  aria-label="Duration"
                  maxLength={100}
                  aria-invalid={Boolean(e?.duration)}
                  className={cell}
                  {...register(`medicines.${i}.duration`)}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Remove medicine"
                  onClick={() => medicines.remove(i)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <input
                placeholder="Instructions (optional)"
                aria-label="Instructions"
                maxLength={300}
                className={cell}
                {...register(`medicines.${i}.instructions`)}
              />
              {e && (
                <p className="text-xs text-red-600">
                  Fill in:{' '}
                  {[e.name, e.dosage, e.frequency, e.duration]
                    .filter(Boolean)
                    .map((x) => x!.message)
                    .join(', ')}
                </p>
              )}
            </div>
          );
        })}
        <Button
          variant="secondary"
          size="sm"
          disabled={medicines.fields.length >= 30}
          onClick={() => medicines.append(EMPTY_MEDICINE)}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add medicine
        </Button>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-700">Tests</legend>
        <p className="text-sm text-slate-500">
          {tests.fields.length === 0
            ? 'No tests.'
            : 'Pick a test from the list so the patient can book it in the app. Other tests can be typed.'}
        </p>
        {tests.fields.map((field, i) => (
          <div key={field.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <TestPicker
              name={testValues[i]?.name ?? ''}
              testId={testValues[i]?.testId}
              branchId={branchId}
              invalid={Boolean(errors.tests?.[i]?.name)}
              className={cell}
              onChange={({ name, testId }) => {
                setValue(`tests.${i}.testId`, testId, { shouldDirty: true });
                setValue(`tests.${i}.name`, name, { shouldDirty: true, shouldValidate: isSubmitted });
              }}
            />
            <input
              placeholder="Instructions (fasting)"
              aria-label="Test instructions"
              maxLength={300}
              className={cell}
              {...register(`tests.${i}.instructions`)}
            />
            <Button variant="ghost" size="sm" aria-label="Remove test" onClick={() => tests.remove(i)}>
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
            {errors.tests?.[i]?.name && (
              <p className="col-span-3 text-xs text-red-600">Fill in: {errors.tests[i].name.message}</p>
            )}
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          disabled={tests.fields.length >= 30}
          onClick={() => tests.append(EMPTY_TEST)}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add test
        </Button>
      </fieldset>

      <TextAreaField
        label="Advice (optional)"
        rows={3}
        maxLength={2000}
        error={errors.advice?.message}
        {...register('advice')}
      />
      <Controller
        control={control}
        name="followUpDate"
        render={({ field }) => (
          <DateField
            label="Follow-up date (optional)"
            clearable
            min={hospitalToday()}
            error={errors.followUpDate?.message}
            {...field}
            value={field.value ?? ''}
          />
        )}
      />
    </div>
  );
}
