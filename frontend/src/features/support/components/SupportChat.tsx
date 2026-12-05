import { zodResolver } from '@hookform/resolvers/zod';
import { Headset, Phone, SendHorizontal, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';

import { Alert, Button, buttonStyles, Spinner, TextAreaField, TextField } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { useContacts } from '@/features/settings';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { applyServerErrors } from '@/lib/form';
import { formatDate } from '@/lib/format';
import type { SupportMessage } from '@/types/api';

import { requestAlertPermission } from '../alerts';
import { useSupportChat } from '../api';

const guestSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number'),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  message: z.string().trim().min(1, 'Type your question').max(2000),
});
type GuestValues = z.infer<typeof guestSchema>;

/** Signed-in patients are already known: only their question is checked. */
const patientSchema = guestSchema.extend({ name: z.string(), phone: z.string(), email: z.string() });

const time = (iso: string) => formatDate(iso, { hour: 'numeric', minute: '2-digit' });

function Bubble({ message: m }: { message: SupportMessage }) {
  const mine = m.sender === 'visitor';
  return (
    <li className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
      {!mine && <span className="px-1 text-[11px] text-slate-500">{m.authorName ?? 'Support'}</span>}
      <p
        className={cn(
          'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap',
          mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800',
        )}
      >
        {m.body}
      </p>
      <span className="px-1 text-[10px] text-slate-400">{time(m.createdAt)}</span>
    </li>
  );
}

/** Message box: Enter sends, Shift+Enter adds a line. */
function Composer({ onSend, pending }: { onSend: (text: string) => void; pending: boolean }) {
  const [text, setText] = useState('');
  const submit = () => {
    const value = text.trim();
    if (!value || pending) return;
    onSend(value);
    setText('');
  };
  return (
    <form
      className="flex items-end gap-2 border-t border-slate-100 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        aria-label="Message"
        rows={1}
        maxLength={2000}
        placeholder="Type a message…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
      />
      <button
        type="submit"
        aria-label="Send"
        disabled={!text.trim() || pending}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40"
      >
        {pending ? <Spinner className="size-4" /> : <SendHorizontal className="size-5" aria-hidden="true" />}
      </button>
    </form>
  );
}

function StartForm({ chat }: { chat: ReturnType<typeof useSupportChat> }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<GuestValues>({
    resolver: zodResolver(chat.isPatient ? patientSchema : guestSchema),
    defaultValues: { name: '', phone: '', email: '', message: '' },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    // So a reply can reach them after they close the chat.
    void requestAlertPermission();
    chat.start.mutate(
      chat.isPatient
        ? { message: values.message }
        : {
            name: values.name,
            phone: values.phone,
            message: values.message,
            ...(values.email && { email: values.email }),
          },
      { onError: (error) => setFormError(applyServerErrors(error, setError)) },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <p className="text-sm text-slate-600">
        {chat.isPatient
          ? 'Send us your question. Our team replies here.'
          : 'Tell us who you are and what you need. Our team replies here, usually within working hours.'}
      </p>
      {formError && <Alert tone="error">{formError}</Alert>}
      {!chat.isPatient && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label="Your name"
              autoComplete="name"
              error={errors.name?.message}
              {...register('name')}
            />
            <TextField
              label="Mobile number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              error={errors.phone?.message}
              {...register('phone')}
            />
          </div>
          <TextField
            label="Email (optional)"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
        </>
      )}
      <TextAreaField
        label="Your question"
        rows={3}
        maxLength={2000}
        error={errors.message?.message}
        {...register('message')}
      />
      <Button type="submit" className="w-full" isLoading={chat.start.isPending}>
        <SendHorizontal className="size-4" aria-hidden="true" />
        Start chat
      </Button>
    </form>
  );
}

/** Chat with the hospital's support team (website and patient app). */
/**
 * Shown instead of the visitor chat when a staff account is signed in on this browser (the
 * website and admin console share one sign-in). Staff answer chats from the admin console.
 */
function StaffNotice() {
  return (
    <div className="space-y-3 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        <ShieldCheck className="size-6" aria-hidden="true" />
      </span>
      <p className="font-medium text-slate-900">You&apos;re signed in as hospital staff</p>
      <p className="text-sm text-slate-500">
        Visitors&apos; messages arrive in the admin console, where you can read and reply to them.
      </p>
      <Link to="/admin/support" className={cn(buttonStyles(), 'w-full')}>
        Open Support chat
      </Link>
      <p className="text-xs text-slate-400">
        To try the chat as a visitor, open the website in a private window or sign out of the admin console.
      </p>
    </div>
  );
}

export function SupportChat({ open }: { open: boolean }) {
  const contacts = useContacts();
  const { user } = useAuth();
  const isStaff = user?.role === 'admin';
  const chat = useSupportChat(open && contacts.chatEnabled && !isStaff);
  const list = useRef<HTMLUListElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [chat.messages.length]);

  if (isStaff) return <StaffNotice />;

  if (!contacts.chatEnabled) {
    return (
      <div className="space-y-3 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <Headset className="size-6" aria-hidden="true" />
        </span>
        <p className="font-medium text-slate-900">Chat is offline right now</p>
        <p className="text-sm text-slate-500">Please call us and our team will help you.</p>
        <a
          href={`tel:${contacts.supportPhone}`}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white"
        >
          <Phone className="size-4" aria-hidden="true" />
          Call {contacts.supportPhone}
        </a>
      </div>
    );
  }

  if (chat.loading) return <Spinner className="mx-auto my-8 size-6 text-brand-600" />;
  if (!chat.conversationId) return <StartForm chat={chat} />;

  return (
    <div className="flex flex-col">
      <ul
        ref={list}
        aria-live="polite"
        className="max-h-[50dvh] min-h-48 space-y-3 overflow-y-auto overscroll-contain pr-1 pb-3 sm:max-h-80"
      >
        {chat.messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
      </ul>
      {chat.send.isError && <Alert tone="error">{getErrorMessage(chat.send.error)}</Alert>}
      <Composer
        pending={chat.send.isPending}
        onSend={(text) => {
          void requestAlertPermission();
          chat.send.mutate(text);
        }}
      />
      <p className="mt-2 text-center text-[11px] text-slate-400">
        {contacts.supportHours
          ? `Support hours: ${contacts.supportHours}`
          : 'Replies appear here automatically.'}
      </p>
    </div>
  );
}
