import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, Switch, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { emailAddress, orEmpty, phoneNumber } from '@/lib/schemas';
import type { SiteSettings } from '@/types/api';

import { useUpdateSettings } from '../api';

/** Emergency lines can be short codes (108, 112). */
const emergencyNumber = z
  .string()
  .regex(/^\+?(?:[\s-]*\d){3,15}[\s-]*$/, 'Enter a phone number or short code such as 108')
  .max(20);

const schema = z.object({
  supportPhone: orEmpty(phoneNumber),
  emergencyPhone: orEmpty(emergencyNumber),
  supportEmail: orEmpty(emailAddress),
  supportHours: z.string().trim().max(120),
  chatEnabled: z.boolean(),
});
type Values = z.infer<typeof schema>;

const toValues = (s: SiteSettings): Values => ({
  supportPhone: s.supportPhone ?? '',
  emergencyPhone: s.emergencyPhone ?? '',
  supportEmail: s.supportEmail ?? '',
  supportHours: s.supportHours ?? '',
  chatEnabled: s.chatEnabled,
});

/** Phone numbers, email and hours shown on the website's "Click to Call" card, plus the chat switch. */
export function ContactsCard({ settings }: { settings: SiteSettings }) {
  const update = useUpdateSettings();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    setValue,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) });
  const chatEnabled = useWatch({ control, name: 'chatEnabled' });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        reset(toValues(saved));
        setMessage({ tone: 'success', text: 'Saved. The website shows the new details right away.' });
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
        <h2 className="text-sm font-semibold text-slate-900">Contacts & chat</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Shown on the website&apos;s &ldquo;Click to Call&rdquo; card, the emergency buttons and the contact
          page.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Support phone"
            maxLength={20}
            type="tel"
            placeholder="+91 20 4000 1000"
            hint="Patients call this from the website"
            error={errors.supportPhone?.message}
            {...register('supportPhone')}
          />
          <TextField
            label="Emergency number"
            maxLength={20}
            type="tel"
            placeholder="108"
            hint="Shown on every emergency button"
            error={errors.emergencyPhone?.message}
            {...register('emergencyPhone')}
          />
          <TextField
            label="Support email (optional)"
            maxLength={254}
            type="email"
            error={errors.supportEmail?.message}
            {...register('supportEmail')}
          />
          <TextField
            label="Support hours (optional)"
            maxLength={120}
            placeholder="Mon–Sat, 9 AM – 8 PM"
            error={errors.supportHours?.message}
            {...register('supportHours')}
          />
        </div>
        <div className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Website chat</p>
            <p className="text-sm text-slate-500">
              {chatEnabled
                ? 'Visitors can message the support team from "Contact Us".'
                : 'Visitors see that chat is offline and are asked to call.'}
            </p>
          </div>
          <Switch
            label="Website chat"
            checked={chatEnabled}
            onChange={(on) => setValue('chatEnabled', on, { shouldDirty: true })}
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
            Save contacts
          </Button>
        </div>
      </form>
    </section>
  );
}
