import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

/** Same limit as the API. */
const MAX_VALIDITY_DAYS = 30;

const schema = z.object({
  appointmentValidityDays: z
    .number({ error: 'Enter a number of days' })
    .int('Enter whole days')
    .min(0, 'Enter 0 or more')
    .max(MAX_VALIDITY_DAYS, `At most ${MAX_VALIDITY_DAYS} days`),
});
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({ appointmentValidityDays: s.appointmentValidityDays });

/**
 * How long a booking stays valid after its appointment date. Within that time a patient who
 * missed their slot can still be checked in (they join that day's queue), and they appear on
 * the front desk's "Missed appointments" call list.
 */
export function AppointmentRulesCard({ settings }: { settings: SiteSettings }) {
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
          text: 'Saved. Check-in and the missed list follow the new period now.',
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
        <h2 className="text-sm font-semibold text-slate-900">Appointments</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          How long a booking stays valid when the patient misses their appointment day.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <div className="max-w-xs">
          <TextField
            label="Booking valid for (days after the appointment)"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_VALIDITY_DAYS}
            step={1}
            hint={`0 to ${MAX_VALIDITY_DAYS}. 0 means the appointment day only.`}
            error={errors.appointmentValidityDays?.message}
            {...register('appointmentValidityDays', { valueAsNumber: true })}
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
