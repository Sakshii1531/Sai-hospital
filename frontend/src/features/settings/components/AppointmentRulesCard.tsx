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
const MIN_GRACE_MINUTES = 5;
const MAX_GRACE_MINUTES = 120;

const schema = z.object({
  missedGraceMinutes: z
    .number({ error: 'Enter a number of minutes' })
    .int('Enter whole minutes')
    .min(MIN_GRACE_MINUTES, `At least ${MIN_GRACE_MINUTES} minutes`)
    .max(MAX_GRACE_MINUTES, `At most ${MAX_GRACE_MINUTES} minutes`),
  appointmentValidityDays: z
    .number({ error: 'Enter a number of days' })
    .int('Enter whole days')
    .min(0, 'Enter 0 or more')
    .max(MAX_VALIDITY_DAYS, `At most ${MAX_VALIDITY_DAYS} days`),
});
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({
  missedGraceMinutes: s.missedGraceMinutes,
  appointmentValidityDays: s.appointmentValidityDays,
});

/**
 * When a visit counts as missed, and how long the booking stays usable after that. A patient not
 * checked in within the grace minutes after their time is marked missed (the slot is let go,
 * nobody else's time moves). Until the appointment date plus the validity days they can pick a
 * new time at no charge, or walk in and join that day's queue; they also appear on the front
 * desk's "Missed appointments" call list. After that the booking expires.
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
          text: 'Saved. Visits missed from now on follow the new rules; bookings already missed keep the day they were given.',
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
          When a visit counts as missed, and how long the booking can still be used after that.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
          <TextField
            label="Check-in grace (minutes after the appointment time)"
            type="number"
            inputMode="numeric"
            min={MIN_GRACE_MINUTES}
            max={MAX_GRACE_MINUTES}
            step={1}
            hint="Not checked in by then: marked missed and the slot is let go. Later patients keep their times."
            error={errors.missedGraceMinutes?.message}
            {...register('missedGraceMinutes', { valueAsNumber: true })}
          />
          <TextField
            label="Booking valid for (days after the appointment)"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_VALIDITY_DAYS}
            step={1}
            hint={`0 to ${MAX_VALIDITY_DAYS}. Until then a missed patient can pick a new time for free, or walk in. 0: the appointment day only.`}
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
