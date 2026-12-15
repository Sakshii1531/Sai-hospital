import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

/** Same limits as the API. */
const MAX_VALIDITY_DAYS = 30;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const time = (label: string) => z.string().regex(TIME, `Enter ${label} as HH:MM`);

const schema = z
  .object({
    labValidityDays: z
      .number({ error: 'Enter a number of days' })
      .int('Enter whole days')
      .min(0, 'Enter 0 or more')
      .max(MAX_VALIDITY_DAYS, `At most ${MAX_VALIDITY_DAYS} days`),
    labOpensAt: time('the opening time'),
    fastingWindowEndsAt: time('the time'),
    labClosesAt: time('the closing time'),
    labExpiryRefundPercent: z
      .number({ error: 'Enter a percentage' })
      .int('Enter a whole number')
      .min(0, 'Enter 0 or more')
      .max(100, 'At most 100'),
  })
  .refine((v) => v.labOpensAt < v.fastingWindowEndsAt, {
    path: ['fastingWindowEndsAt'],
    message: 'Must be after the lab opens',
  })
  .refine((v) => v.fastingWindowEndsAt <= v.labClosesAt, {
    path: ['labClosesAt'],
    message: 'Must be at or after the end of the fasting window',
  });
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({
  labValidityDays: s.labValidityDays,
  labOpensAt: s.labOpensAt,
  fastingWindowEndsAt: s.fastingWindowEndsAt,
  labClosesAt: s.labClosesAt,
  labExpiryRefundPercent: s.labExpiryRefundPercent,
});

/**
 * Lab visit rules. Patients booking tests at the hospital pick a collection window: "morning,
 * fasting" (lab opening to the end of the fasting window) or "any time in lab hours". A booking not
 * used on its day stays valid for the validity days, then expires on its own.
 */
export function LabRulesCard({ settings }: { settings: SiteSettings }) {
  const update = useUpdateSettings();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        reset(toValues(saved));
        setMessage({
          tone: 'success',
          text: 'Saved. New lab bookings use these rules; existing bookings keep the date they were given.',
        });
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
        <h2 className="text-sm font-semibold text-slate-900">Lab tests at the hospital</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Lab hours, the morning fasting window, and how long a lab booking stays valid if the patient misses
          their day.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-3">
          <TextField
            label="Lab opens at"
            type="time"
            error={errors.labOpensAt?.message}
            {...register('labOpensAt')}
          />
          <TextField
            label="Fasting window ends at"
            type="time"
            hint="Morning, fasting: from opening until this time."
            error={errors.fastingWindowEndsAt?.message}
            {...register('fastingWindowEndsAt')}
          />
          <TextField
            label="Lab closes at"
            type="time"
            error={errors.labClosesAt?.message}
            {...register('labClosesAt')}
          />
        </div>
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <TextField
            label="Booking valid for (days after the visit date)"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_VALIDITY_DAYS}
            step={1}
            hint={`0 to ${MAX_VALIDITY_DAYS}. A patient who misses their date can still come in until then; after that the booking expires. Also the time a missed home collection has to visit the lab instead.`}
            error={errors.labValidityDays?.message}
            {...register('labValidityDays', { valueAsNumber: true })}
          />
          <TextField
            label="Refund when a paid booking expires unused (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={1}
            hint="0: the amount paid is kept. Patients are reminded the day after a missed visit and on the last valid day, and told this rule each time."
            error={errors.labExpiryRefundPercent?.message}
            {...register('labExpiryRefundPercent', { valueAsNumber: true })}
          />
        </div>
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
