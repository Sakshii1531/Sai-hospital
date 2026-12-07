import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextAreaField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

/** Empty, or between min and max characters. Empty brings back the built-in wording. */
const optionalText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .refine((v) => v === '' || v.length >= min, `At least ${min} characters`);

const schema = z.object({
  hospitalName: optionalText(2, 80),
  heroTitle: optionalText(3, 80),
  heroText: optionalText(3, 240),
});
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({
  hospitalName: s.hospitalName,
  heroTitle: s.heroTitle ?? '',
  heroText: s.heroText ?? '',
});

/** The hospital's name (website, app, emails) and the home banner's heading and text. */
export function WebsiteTextCard({ settings }: { settings: SiteSettings }) {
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
        setMessage({ tone: 'success', text: 'Saved. The website shows the new text right away.' });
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
        <h2 className="text-sm font-semibold text-slate-900">Hospital name & home banner</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          The name appears in the website header and footer, the app, the browser tab and emails. Leave a field
          empty to use the built-in wording.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <TextField
          label="Hospital name"
          placeholder="Sai Hospital"
          maxLength={80}
          error={errors.hospitalName?.message}
          {...register('hospitalName')}
        />
        <TextField
          label="Banner heading (optional)"
          placeholder="Your health, in expert hands"
          maxLength={80}
          error={errors.heroTitle?.message}
          {...register('heroTitle')}
        />
        <TextAreaField
          label="Banner text (optional)"
          rows={3}
          maxLength={240}
          placeholder="Book a consultation with our specialists, order lab tests and get your reports online, all in one place."
          error={errors.heroText?.message}
          {...register('heroText')}
        />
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
            Save text
          </Button>
        </div>
      </form>
    </section>
  );
}
