import { CircleCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import { Spinner } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { emailAddress } from '@/lib/schemas';
import { useSiteName } from '@/features/settings';

import { useSubscribe } from '../api';

/** The footer's newsletter sign-up: an email box, the consent note and a wide Subscribe button. */
export function NewsletterForm() {
  const siteName = useSiteName();
  const id = useId();
  const subscribe = useSubscribe();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (subscribe.isSuccess) {
    return (
      <p
        role="status"
        className="flex items-start gap-2.5 rounded-xl bg-white p-4 text-[15px] text-slate-700 ring-1 ring-slate-200"
      >
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />
        Thanks for subscribing. Look out for health tips and offers from {siteName} in your inbox.
      </p>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = emailAddress.safeParse(email);
        if (!parsed.success) return setError(parsed.error.issues[0]!.message);
        setError(null);
        subscribe.mutate(parsed.data, { onError: (err) => setError(getErrorMessage(err)) });
      }}
    >
      <label htmlFor={`${id}-email`} className="sr-only">
        Email address
      </label>
      <input
        id={`${id}-email`}
        type="email"
        autoComplete="email"
        placeholder="Email address"
        value={email}
        maxLength={254}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note${error ? ` ${id}-error` : ''}`}
        className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none aria-invalid:border-red-400"
      />
      {error && (
        <p id={`${id}-error`} className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <p id={`${id}-note`} className="mt-3 text-[13px] leading-relaxed text-slate-600">
        By providing your email, you agree to receive health tips and offers from{' '}
        <strong className="font-semibold text-slate-800">{siteName}</strong>. You can unsubscribe at any time.
        Read about how we use your details on our{' '}
        <Link to="/contact" className="underline underline-offset-2 hover:text-slate-900">
          contact page
        </Link>
        .
      </p>
      <button
        type="submit"
        disabled={subscribe.isPending}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-base font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-70"
      >
        {subscribe.isPending && <Spinner className="size-5" />}
        Subscribe
      </button>
    </form>
  );
}
