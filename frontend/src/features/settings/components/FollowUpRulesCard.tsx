import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { cn } from '@/lib/cn';
import { applyServerErrors } from '@/lib/form';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

/** Same limits as the API. */
const MAX_DAYS = 90;

const schema = z.object({
  followUpCharge: z.enum(['full', 'discounted', 'free']),
  followUpDiscountPercent: z
    .number({ error: 'Enter a percentage' })
    .int('Enter a whole number')
    .min(1, 'Enter 1 or more')
    .max(99, 'At most 99. For 100%, choose Free'),
  followUpValidityDays: z
    .number({ error: 'Enter a number of days' })
    .int('Enter whole days')
    .min(1, 'Enter 1 or more')
    .max(MAX_DAYS, `At most ${MAX_DAYS} days`),
});
type Values = z.infer<typeof schema>;

const CHOICES = [
  { value: 'full', label: 'Full fee', text: 'The same as any visit' },
  { value: 'discounted', label: 'Discounted', text: "A percentage off the doctor's fee" },
  { value: 'free', label: 'Free', text: 'Nothing to pay' },
] as const;

const toValues = (s: SiteSettings): Values => ({
  followUpCharge: s.followUpCharge,
  followUpDiscountPercent: s.followUpDiscountPercent,
  followUpValidityDays: s.followUpValidityDays,
});

/** What a follow-up the doctor advised costs. Applied by itself when the patient or front desk books it. */
export function FollowUpRulesCard({ settings }: { settings: SiteSettings }) {
  const update = useUpdateSettings();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) });
  const charge = useWatch({ control, name: 'followUpCharge' });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        reset(toValues(saved));
        setMessage({ tone: 'success', text: 'Saved. It applies to follow-ups booked from now on.' });
      },
      onError: (error) => {
        const text = applyServerErrors(error, setError);
        if (text) setMessage({ tone: 'error', text });
      },
    });
  });

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Follow-up visits</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          What patients pay when they come back to the same doctor, who advised a follow-up.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <fieldset>
          <legend className="sr-only">Follow-up fee</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {CHOICES.map((c) => (
              <label
                key={c.value}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3.5 py-3',
                  charge === c.value
                    ? 'border-brand-600 bg-brand-50'
                    : 'border-slate-200 hover:border-slate-300',
                )}
              >
                <input
                  type="radio"
                  value={c.value}
                  className="mt-0.5 size-4 accent-brand-600"
                  {...register('followUpCharge')}
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{c.label}</span>
                  <span className="block text-xs text-slate-500">{c.text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {/* Hidden rather than removed, so a typed value survives switching back and forth. */}
        <div className={cn('grid gap-4 sm:max-w-xl sm:grid-cols-2', charge === 'full' && 'hidden')}>
          <div className={cn(charge !== 'discounted' && 'hidden')}>
            <TextField
              label="Discount (%)"
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              step={1}
              hint="Off the doctor's consultation fee"
              error={errors.followUpDiscountPercent?.message}
              {...register('followUpDiscountPercent', { valueAsNumber: true })}
            />
          </div>
          <TextField
            label="Valid for (days after the visit)"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_DAYS}
            step={1}
            hint="Later dates cost the full fee"
            error={errors.followUpValidityDays?.message}
            {...register('followUpValidityDays', { valueAsNumber: true })}
          />
        </div>
        {charge !== 'full' && (
          <p className="text-xs text-slate-500">
            One follow-up per visit, with the same doctor and for the same patient. If a membership gives a
            better price, the patient gets that one.
          </p>
        )}
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={!isDirty || update.isPending}
            onClick={() => reset()}
          >
            Discard
          </Button>
          <Button type="submit" disabled={!isDirty} isLoading={update.isPending}>
            Save
          </Button>
        </div>
      </form>
    </section>
  );
}
