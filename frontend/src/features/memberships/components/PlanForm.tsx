import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch, type FieldErrors } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextField } from '@/components/ui';
import { cn } from '@/lib/cn';
import { applyServerErrors } from '@/lib/form';
import { requiredNumber, titleText } from '@/lib/schemas';
import type { BenefitKey, MembershipPlan, PlanBenefit } from '@/types/api';

import { useCreatePlan, useUpdatePlan } from '../api';
import { BENEFIT_KEYS, BENEFITS } from '../benefits';

const row = z.object({
  enabled: z.boolean(),
  type: z.enum(['percent', 'flat']),
  // Empty number inputs give NaN; only checked rows are validated (below).
  value: z.number().or(z.nan()),
});

const schema = z
  .object({
    name: titleText(2, 60),
    price: requiredNumber(0, 1000000),
    validityDays: requiredNumber(1, 3650),
    benefits: z.object(
      Object.fromEntries(BENEFIT_KEYS.map((k) => [k, row])) as Record<BenefitKey, typeof row>,
    ),
  })
  .superRefine((form, ctx) => {
    const chosen = BENEFIT_KEYS.filter((k) => form.benefits[k].enabled);
    if (chosen.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'Choose at least one benefit', path: ['benefits'] });
    }
    for (const key of chosen) {
      const { kind } = BENEFITS[key];
      if (kind === 'flag') continue;
      const { type, value } = form.benefits[key];
      const max = kind === 'count' ? 100 : type === 'percent' ? 100 : 1000000;
      const message = Number.isNaN(value)
        ? 'Required'
        : !Number.isInteger(value)
          ? 'Enter a whole number'
          : value < 1
            ? 'Must be at least 1'
            : value > max
              ? `At most ${max}`
              : undefined;
      if (message) ctx.addIssue({ code: 'custom', message, path: ['benefits', key, 'value'] });
    }
  });

type FormInput = z.input<typeof schema>;
type FormValues = z.output<typeof schema>;

function toFormBenefits(benefits: PlanBenefit[] = []): FormInput['benefits'] {
  return Object.fromEntries(
    BENEFIT_KEYS.map((key) => {
      const b = benefits.find((x) => x.key === key);
      return [key, { enabled: Boolean(b), type: b?.type ?? 'percent', value: b?.value ?? Number.NaN }];
    }),
  ) as FormInput['benefits'];
}

function toApiBenefits(form: FormValues['benefits']): PlanBenefit[] {
  return BENEFIT_KEYS.filter((key) => form[key].enabled).map((key) => {
    const { kind } = BENEFITS[key];
    const { type, value } = form[key];
    if (kind === 'discount') return { key, type, value };
    if (kind === 'count') return { key, value };
    return { key };
  });
}

export function PlanForm({ plan, onDone }: { plan?: MembershipPlan; onDone: () => void }) {
  const create = useCreatePlan();
  const update = useUpdatePlan();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: plan?.name ?? '',
      price: plan?.price ?? 999,
      validityDays: plan?.validityDays ?? 365,
      benefits: toFormBenefits(plan?.benefits),
    },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    const data = {
      name: values.name,
      price: values.price,
      validityDays: values.validityDays,
      benefits: toApiBenefits(values.benefits),
    };
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (plan) update.mutate({ id: plan.id, data }, { onSuccess: onDone, onError });
    else create.mutate(data, { onSuccess: onDone, onError });
  });

  const benefits = useWatch({ control, name: 'benefits' });
  const benefitErrors = errors.benefits as
    (FieldErrors<FormInput['benefits']> & { message?: string }) | undefined;
  const num = { valueAsNumber: true } as const;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <TextField
            label="Plan name"
            maxLength={60}
            placeholder="Gold"
            error={errors.name?.message}
            {...register('name')}
          />
        </div>
        <TextField
          label="Price (₹)"
          type="number"
          min={0}
          error={errors.price?.message}
          {...register('price', num)}
        />
        <TextField
          label="Valid for (days)"
          type="number"
          min={1}
          hint="365 = one year"
          error={errors.validityDays?.message}
          {...register('validityDays', num)}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium text-slate-700">Benefits</legend>
        <p className="text-xs text-slate-500">
          Tick what this plan includes. Patients see exactly these benefits, worded from your values.
        </p>
        {benefitErrors?.message && <p className="text-sm text-red-600">{benefitErrors.message}</p>}
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
          {BENEFIT_KEYS.map((key) => {
            const info = BENEFITS[key];
            const current = benefits[key];
            const valueError = benefitErrors?.[key]?.value?.message;
            const id = `benefit-${key}`;
            return (
              <li key={key} className={cn('px-3 py-2.5', current.enabled && 'bg-brand-50/40')}>
                <div className="flex items-start gap-3">
                  <input
                    id={id}
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 accent-brand-600"
                    {...register(`benefits.${key}.enabled`)}
                  />
                  <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <info.icon className="size-4 text-slate-400" aria-hidden="true" />
                      {info.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{info.help}</span>
                  </label>
                  {current.enabled && info.kind !== 'flag' && (
                    <div className="flex shrink-0 items-start gap-1.5">
                      {info.kind === 'discount' && (
                        <select
                          aria-label={`${info.label}: discount type`}
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-[13px] focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
                          {...register(`benefits.${key}.type`)}
                        >
                          <option value="percent">% off</option>
                          <option value="flat">₹ flat off</option>
                        </select>
                      )}
                      <input
                        type="number"
                        min={1}
                        aria-label={
                          info.kind === 'count'
                            ? `${info.label}: how many`
                            : `${info.label}: ${current.type === 'percent' ? 'percent' : 'rupees'}`
                        }
                        aria-invalid={valueError ? true : undefined}
                        placeholder={
                          info.kind === 'count' ? 'How many' : current.type === 'percent' ? '%' : '₹'
                        }
                        className={cn(
                          'h-8 w-24 rounded-md border border-slate-300 bg-white px-2 text-[13px] focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none',
                          valueError && 'border-red-500',
                        )}
                        {...register(`benefits.${key}.value`, num)}
                      />
                    </div>
                  )}
                </div>
                {current.enabled && valueError && (
                  <p className="mt-1 text-right text-xs text-red-600">{valueError}</p>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={plan ? 'Save changes' : 'Add plan'}
      />
    </form>
  );
}
