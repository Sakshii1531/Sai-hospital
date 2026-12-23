import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Mail, MailCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { emailAddress } from '@/lib/schemas';

import { useForgotPassword } from '../hooks/use-auth';

const schema = z.object({ email: emailAddress });
type Values = z.infer<typeof schema>;

/** Step 1 of a password reset: ask for the email and send the link. */
export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched' });

  const onSubmit = handleSubmit(({ email }) => {
    setFormError(null);
    forgot.mutate(
      { email },
      {
        onSuccess: () => setSentTo(email),
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  if (sentTo) {
    return (
      <div className="text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <MailCheck className="size-7" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-[1.65rem] font-semibold tracking-tight text-slate-900">Check your email</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          If an account exists for <span className="font-medium text-slate-800">{sentTo}</span>, we have sent
          a link to reset your password. It is valid for a limited time and works once.
        </p>
        <p className="mt-3 text-xs text-slate-500">Didn't get it? Check your spam folder, or try again.</p>
        <div className="mt-6 space-y-2">
          <Link
            to="/admin/login"
            className="flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700"
          >
            Back to sign in
          </Link>
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="w-full py-2 text-sm font-medium text-brand-700 hover:underline"
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Forgot your password?</h1>
      <p className="mt-1.5 mb-7 text-sm leading-relaxed text-slate-500">
        For hospital staff: enter your work email and we will send you a link to set a new password. Patients
        don&apos;t need a password: they sign in with a code sent to their mobile.
      </p>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          placeholder="you@example.com"
          icon={<Mail />}
          className="h-11 rounded-xl lg:h-11"
          error={errors.email?.message}
          {...register('email')}
        />
        <Button
          type="submit"
          size="lg"
          className="mt-6 h-12 w-full rounded-xl shadow-lg shadow-brand-600/25"
          isLoading={forgot.isPending}
        >
          Send reset link
        </Button>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link
          to="/admin/login"
          className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to sign in
        </Link>
      </p>
    </>
  );
}
