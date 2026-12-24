import { zodResolver } from '@hookform/resolvers/zod';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextAreaField, TextField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { applyServerErrors } from '@/lib/form';
import { formatCurrency } from '@/lib/format';
import { clearableText, requiredNumber, titleText } from '@/lib/schemas';
import type { DiagnosticTest } from '@/types/api';

import { useCreateDiagnosticTest, useDiagnosticTests, useUpdateDiagnosticTest } from '../api';
import { formatTurnaround } from '../turnaround';

const schema = z.object({
  name: titleText(2, 150),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{2,20}$/, '2–20 letters, digits or dashes'),
  category: titleText(2, 60),
  description: clearableText(1000),
  preparation: clearableText(500),
  price: requiredNumber(0, 1000000),
  /** "" : the longest fasting among its tests. */
  fastingHours: z.union([z.literal(''), z.coerce.number().int('Whole numbers only').min(0).max(24)]),
  homeCollection: z.boolean(),
  featured: z.boolean(),
  branchIds: z.array(z.string()).min(1, 'Offer it at one branch at least'),
  includedTestIds: z.array(z.string()).min(2, 'Pick at least two tests'),
});

/**
 * A package of single tests (e.g. a full body check-up): booked like one test, at its own price.
 * Its sample types and report time come from its tests; the server checks they are offered at the
 * package's branches (and at home, when it is).
 */
export function PackageForm({ pkg, onDone }: { pkg?: DiagnosticTest; onDone: () => void }) {
  const create = useCreateDiagnosticTest();
  const update = useUpdateDiagnosticTest();
  const branches = useBranchOptions();
  const tests = useDiagnosticTests({ page: 1, limit: 100, kind: 'test', isActive: 'true' });
  const [search, setSearch] = useState('');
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
      name: pkg?.name ?? '',
      code: pkg?.code ?? '',
      category: pkg?.category ?? 'Health packages',
      description: pkg?.description ?? '',
      preparation: pkg?.preparation ?? '',
      // Empty, so a new package is never saved as free by mistake.
      price: pkg?.price ?? Number.NaN,
      fastingHours: (pkg?.fastingHours ?? '') as number | '',
      homeCollection: pkg?.homeCollection ?? false,
      featured: pkg?.featured ?? false,
      branchIds: pkg?.branches.map((b) => b.id) ?? [],
      includedTestIds: pkg?.includes?.map((i) => i.id) ?? [],
    },
  });
  const [chosen, price, homeCollection, branchIds] = useWatch({
    control,
    name: ['includedTestIds', 'price', 'homeCollection', 'branchIds'],
  });

  const all = useMemo(() => tests.data?.items ?? [], [tests.data]);
  const byId = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  const picked = chosen.flatMap((id) => byId.get(id) ?? []);
  const separately = picked.reduce((sum, t) => sum + t.price, 0);
  const saving = Number.isNaN(Number(price)) ? 0 : separately - Number(price);
  const reportIn = picked.length ? Math.max(...picked.map((t) => t.turnaroundHours)) : 0;
  const fastingFromTests = picked.length ? Math.max(...picked.map((t) => t.fastingHours ?? 0)) : 0;
  const sampleTypes = [...new Set(picked.map((t) => t.sampleType || 'Blood'))].join(', ');
  // What would stop it being saved: told here, before the server says so.
  const notAtHome = homeCollection ? picked.filter((t) => !t.homeCollection) : [];
  const notAtBranch = picked.filter((t) => branchIds.some((b) => !t.branches.some((x) => x.id === b)));
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? all.filter((t) => t.name.toLowerCase().includes(needle) || t.code.toLowerCase().includes(needle))
    : all;

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    const { fastingHours, ...rest } = values;
    if (pkg) {
      // null: back to the longest fasting among its tests.
      const data = { ...rest, fastingHours: fastingHours === '' ? null : fastingHours };
      update.mutate({ id: pkg.id, data }, { onSuccess: onDone, onError });
    } else {
      const data = { ...rest, ...(fastingHours !== '' && { fastingHours }), isPackage: true };
      create.mutate(data, { onSuccess: onDone, onError });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Package name"
          maxLength={150}
          placeholder="Full body check-up"
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Code"
          placeholder="FBC-PKG"
          maxLength={20}
          error={errors.code?.message}
          {...register('code')}
        />
        <TextField
          label="Category"
          maxLength={60}
          error={errors.category?.message}
          {...register('category')}
        />
        <TextField
          label="Package price (₹)"
          type="number"
          min={0}
          error={errors.price?.message}
          hint={
            picked.length
              ? saving > 0
                ? `Tests separately: ${formatCurrency(separately)} · patients save ${formatCurrency(saving)}`
                : `Tests separately: ${formatCurrency(separately)}`
              : undefined
          }
          {...register('price', { valueAsNumber: true })}
        />
      </div>

      <Controller
        control={control}
        name="includedTestIds"
        render={({ field, fieldState }) => (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">
              Tests in this package{' '}
              {field.value.length > 0 && <span className="text-slate-500">({field.value.length})</span>}
            </legend>
            <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 focus-within:ring-2 focus-within:ring-brand-500">
              <Search className="size-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tests by name or code"
                aria-label="Search tests"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
            <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {tests.isPending && <li className="px-3 py-2 text-sm text-slate-500">Loading tests…</li>}
              {!tests.isPending && shown.length === 0 && (
                <li className="px-3 py-2 text-sm text-slate-500">No tests match.</li>
              )}
              {shown.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={field.value.includes(t.id)}
                      onChange={(e) =>
                        field.onChange(
                          e.target.checked ? [...field.value, t.id] : field.value.filter((id) => id !== t.id),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900">{t.name}</span>
                      <span className="text-slate-500">
                        {' '}
                        · {t.code}
                        {t.sampleType && ` · ${t.sampleType}`}
                      </span>
                    </span>
                    <span className="shrink-0 text-slate-600">{formatCurrency(t.price)}</span>
                  </label>
                </li>
              ))}
            </ul>
            {fieldState.error && <p className="text-sm text-red-600">{fieldState.error.message}</p>}
            {picked.length > 0 && (
              <p className="text-xs text-slate-500">
                Samples: {sampleTypes} · report in {formatTurnaround(reportIn)}
                {fastingFromTests > 0 && ` · ${fastingFromTests} hrs fasting (from its tests)`}
              </p>
            )}
          </fieldset>
        )}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Fasting needed (hours)"
          type="number"
          min={0}
          max={24}
          placeholder={String(fastingFromTests)}
          hint="Leave empty to use the longest fasting among its tests."
          error={errors.fastingHours?.message}
          {...register('fastingHours')}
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
      {notAtHome.length > 0 && (
        <Alert tone="info">
          Not collected at home: {notAtHome.map((t) => t.name).join(', ')}. Turn off home collection or leave{' '}
          {notAtHome.length === 1 ? 'it' : 'them'} out.
        </Alert>
      )}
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
      {notAtBranch.length > 0 && (
        <Alert tone="info">
          Not offered at every chosen branch: {notAtBranch.map((t) => t.name).join(', ')}.
        </Alert>
      )}
      <TextAreaField
        label="Patient preparation (optional)"
        maxLength={500}
        placeholder="e.g. 10–12 hours overnight fasting; water is fine"
        error={errors.preparation?.message}
        {...register('preparation')}
      />
      <TextAreaField
        label="Description (optional)"
        maxLength={1000}
        placeholder="Who it is for and what it checks"
        error={errors.description?.message}
        {...register('description')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={pkg ? 'Save changes' : 'Add package'}
      />
    </form>
  );
}
