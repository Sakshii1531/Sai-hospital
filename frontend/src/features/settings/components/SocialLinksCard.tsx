import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

const link = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === '' || /^https:\/\/\S+\.\S+/.test(v), 'Enter the full link, starting with https://');

const schema = z.object({ instagramUrl: link, xUrl: link, facebookUrl: link, linkedinUrl: link });
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({
  instagramUrl: s.instagramUrl ?? '',
  xUrl: s.xUrl ?? '',
  facebookUrl: s.facebookUrl ?? '',
  linkedinUrl: s.linkedinUrl ?? '',
});

const FIELDS: Array<{ name: keyof Values; label: string; placeholder: string }> = [
  { name: 'instagramUrl', label: 'Instagram', placeholder: 'https://instagram.com/…' },
  { name: 'xUrl', label: 'X (Twitter)', placeholder: 'https://x.com/…' },
  { name: 'facebookUrl', label: 'Facebook', placeholder: 'https://facebook.com/…' },
  { name: 'linkedinUrl', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/…' },
];

/** The hospital's social profiles, shown as icons under "Follow" in the website footer. */
export function SocialLinksCard({ settings }: { settings: SiteSettings }) {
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
        setMessage({ tone: 'success', text: 'Saved. The footer shows the new links right away.' });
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
        <h2 className="text-sm font-semibold text-slate-900">Social media</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Links in the website footer. Leave a box empty to hide that icon; with none set, the
          &ldquo;Follow&rdquo; row is hidden.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <TextField
              key={f.name}
              label={`${f.label} (optional)`}
              type="url"
              inputMode="url"
              maxLength={300}
              placeholder={f.placeholder}
              error={errors[f.name]?.message}
              {...register(f.name)}
            />
          ))}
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
            Save links
          </Button>
        </div>
      </form>
    </section>
  );
}
