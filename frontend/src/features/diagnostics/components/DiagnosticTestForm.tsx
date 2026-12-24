import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextAreaField, TextField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { applyServerErrors } from '@/lib/form';
import { clearableText, requiredNumber, titleText } from '@/lib/schemas';
import type { DiagnosticTest } from '@/types/api';

import { useCreateDiagnosticTest, useDiagnosticCategories, useUpdateDiagnosticTest } from '../api';

const SUGGESTED_CATEGORIES = ['Pathology', 'Radiology', 'Cardiology', 'Microbiology'];

const schema = z.object({
  name: titleText(2, 150),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{2,20}$/, '2–20 letters, digits or dashes'),
  category: titleText(2, 60),
  description: clearableText(1000),
  sampleType: clearableText(60),
  preparation: clearableText(500),
  turnaroundHours: requiredNumber(1, 720),
  price: requiredNumber(0, 1000000),
  fastingHours: requiredNumber(0, 24),
  homeCollection: z.boolean(),
  featured: z.boolean(),
  branchIds: z.array(z.string()).min(1, 'Offer it at one branch at least'),
});

export function DiagnosticTestForm({ test, onDone }: { test?: DiagnosticTest; onDone: () => void }) {
  const create = useCreateDiagnosticTest();
  const update = useUpdateDiagnosticTest();
  const branches = useBranchOptions();
  const categories = useDiagnosticCategories();
  const listId = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: test?.name ?? '',
      code: test?.code ?? '',
      category: test?.category ?? '',
      description: test?.description ?? '',
      sampleType: test?.sampleType ?? '',
      preparation: test?.preparation ?? '',
      turnaroundHours: test?.turnaroundHours ?? 24,
      // Empty, so a new test is never saved as free by mistake.
      price: test?.price ?? Number.NaN,
      fastingHours: test?.fastingHours ?? 0,
      homeCollection: test?.homeCollection ?? false,
      featured: test?.featured ?? false,
      branchIds: test?.branches.map((b) => b.id) ?? [],
    },
  });

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (test) update.mutate({ id: test.id, data: values }, { onSuccess: onDone, onError });
    else create.mutate(values, { onSuccess: onDone, onError });
  });

  const categoryOptions = [...new Set([...SUGGESTED_CATEGORIES, ...(categories.data ?? [])])];
  const num = { valueAsNumber: true } as const;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Test name"
          maxLength={150}
          placeholder="Complete Blood Count"
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Code"
          placeholder="CBC"
          maxLength={20}
          error={errors.code?.message}
          {...register('code')}
        />
        <TextField
          label="Category"
          maxLength={60}
          list={listId}
          placeholder="Pathology, Radiology…"
          hint="Pick one or type a new category"
          error={errors.category?.message}
          {...register('category')}
        />
        <datalist id={listId}>
          {categoryOptions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <TextField
          label="Sample type (optional)"
          maxLength={60}
          placeholder="Blood, Urine…"
          error={errors.sampleType?.message}
          {...register('sampleType')}
        />
        <TextField
          label="Price (₹)"
          type="number"
          min={0}
          error={errors.price?.message}
          {...register('price', num)}
        />
        <TextField
          label="Report in (hours)"
          type="number"
          min={1}
          error={errors.turnaroundHours?.message}
          {...register('turnaroundHours', num)}
        />
        <TextField
          label="Fasting needed (hours)"
          type="number"
          min={0}
          max={24}
          hint="0 if no fasting. Shown to patients and checked at home collection."
          error={errors.fastingHours?.message}
          {...register('fastingHours', num)}
        />
        <label className="flex items-center gap-2 self-center text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-4 accent-brand-600" {...register('homeCollection')} />
          Can be collected at home
        </label>
        <label className="flex items-center gap-2 self-center text-sm font-medium text-slate-700">
          <input type="checkbox" className="size-4 accent-brand-600" {...register('featured')} />
          Show on the home page
        </label>
      </div>
      <Controller
        control={control}
        name="branchIds"
        render={({ field, fieldState }) => (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">Available at</legend>
            <div className="flex flex-wrap gap-4">
              {branches.map((b) => (
                <label key={b.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={field.value.includes(b.value)}
                    onChange={(e) =>
                      field.onChange(
                        e.target.checked
                          ? [...field.value, b.value]
                          : field.value.filter((id) => id !== b.value),
                      )
                    }
                  />
                  {b.label}
                </label>
              ))}
            </div>
            {fieldState.error && <p className="text-sm text-red-600">{fieldState.error.message}</p>}
          </fieldset>
        )}
      />
      <TextAreaField
        label="Patient preparation (optional)"
        maxLength={500}
        placeholder="e.g. 10–12 hours fasting"
        error={errors.preparation?.message}
        {...register('preparation')}
      />
      <TextAreaField
        label="Description (optional)"
        maxLength={1000}
        error={errors.description?.message}
        {...register('description')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={test ? 'Save changes' : 'Add test'}
      />
    </form>
  );
}
