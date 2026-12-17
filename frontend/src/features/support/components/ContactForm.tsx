import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, Send, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';

import { Alert, Button, buttonStyles, SelectField, TextAreaField, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { cn } from '@/lib/cn';
import { applyServerErrors } from '@/lib/form';

import { useSupportChat } from '../api';
import { guestContactSchema, INQUIRY_TOPICS, patientContactSchema, type ContactValues } from '../schemas';

/**
 * The Contact page's "Send us a message" form. It lands in the same admin inbox as support chat
 * (tagged as a Contact form enquiry, with its topic: appointment, lab test, membership or general)
 * and is accepted even while live chat is switched off. Guests give their name and phone;
 * signed-in patients only choose a topic and write their message.
 */
export function ContactForm() {
  const { user } = useAuth();
  const isStaff = user?.role === 'admin';
  const chat = useSupportChat(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<ContactValues>({
    resolver: zodResolver(chat.isPatient ? patientContactSchema : guestContactSchema),
    // No topic chosen yet: the placeholder shows until the visitor picks one.
    defaultValues: { name: '', phone: '', email: '', topic: '' as ContactValues['topic'], message: '' },
  });

  if (isStaff) {
    return (
      <Alert tone="info" title="You're signed in as hospital staff">
        Messages sent from this form arrive in the admin console.{' '}
        <Link to="/admin/support" className="font-semibold underline">
          Open Support chat
        </Link>
      </Alert>
    );
  }

  if (sentTo !== null) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
        <span className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CircleCheck className="size-6" aria-hidden="true" />
        </span>
        <p className="text-lg font-semibold text-slate-900">Thank you, we have your message</p>
        <p className="max-w-sm text-sm text-slate-600">
          Our team will get back to you{sentTo ? ` on ${sentTo}` : ''}, usually within working hours. You can
          also see our reply in the chat on this website.
        </p>
        <button
          type="button"
          onClick={() => {
            reset();
            setSentTo(null);
          }}
          className={cn(buttonStyles({ variant: 'secondary' }), 'mt-1')}
        >
          Send another message
        </button>
      </div>
    );
  }

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    chat.start.mutate(
      chat.isPatient
        ? { source: 'contact_form', topic: values.topic, message: values.message }
        : {
            source: 'contact_form',
            topic: values.topic,
            name: values.name,
            phone: values.phone,
            message: values.message,
            ...(values.email && { email: values.email }),
          },
      {
        onSuccess: (result) => setSentTo(result.conversation.phone ?? ''),
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      {chat.isPatient ? (
        <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          Sending as {user?.name}. We&apos;ll use the contact details on your account.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Your name"
              autoComplete="name"
              maxLength={100}
              error={errors.name?.message}
              {...register('name')}
            />
            <TextField
              label="Mobile number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              error={errors.phone?.message}
              {...register('phone')}
            />
          </div>
          <TextField
            label="Email (optional)"
            type="email"
            autoComplete="email"
            maxLength={254}
            error={errors.email?.message}
            {...register('email')}
          />
        </>
      )}
      <SelectField
        label="What is this about?"
        placeholder="Choose a topic"
        options={INQUIRY_TOPICS}
        error={errors.topic?.message}
        {...register('topic')}
      />
      <TextAreaField
        label="Your message"
        rows={5}
        maxLength={2000}
        error={errors.message?.message}
        {...register('message')}
      />
      <p className="text-xs text-slate-500">
        For a medical emergency, please call our emergency number instead. By sending this you agree to our{' '}
        <Link to="/privacy" className="underline hover:text-brand-700">
          privacy policy
        </Link>
        .
      </p>
      <Button type="submit" className="w-full sm:w-auto" isLoading={chat.start.isPending}>
        <Send className="size-4" aria-hidden="true" />
        Send message
      </Button>
    </form>
  );
}
