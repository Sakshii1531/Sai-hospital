import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, Eye, EyeOff, Lock, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { newPassword } from '@/lib/schemas';

import { useResetPassword } from '../hooks/use-auth';

const schema = z
  .object({
    newPassword,
    confirmPassword: z.string().min(1, 'Type the password again'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'The passwords do not match',
    path: ['confirmPassword'],
  });
type Values = z.infer<typeof schema>;

const primaryLink =
  'flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700';

/** Step 2 of a password reset: opened from the emailed link (?token=…). */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const reset = useResetPassword();
  const [done, setDone] = useState(false);
  const [show, setShow] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched' });

  if (!token) {
    return (
      <Notice
        tone="warning"
        title="This link is not complete"
        text="Open the link from the email again, or request a new one."
        action={
          <Link to="/forgot-password" className={primaryLink}>
            Request a new link
          </Link>
        }
      />
    );
  }

  if (done) {
    return (
      <Notice
        tone="success"
        title="Password changed"
        text="Your new password is set and you have been signed out on every device. Sign in with your new password."
        action={
          <Link to="/admin/login" className={primaryLink}>
            Sign in
          </Link>
        }
      />
    );
  }

  const onSubmit = handleSubmit(({ newPassword }) => {
    setFormError(null);
    reset.mutate(
      { token, newPassword },
      {
        onSuccess: () => setDone(true),
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  const toggle = (
    <button
      type="button"
      onClick={() => setShow((v) => !v)}
      aria-label={show ? 'Hide password' : 'Show password'}
      aria-pressed={show}
      className="flex size-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
    >
      {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );

  return (
    <>
      <h1 className="text-[1.65rem] font-semibold tracking-tight text-slate-900">Set a new password</h1>
      <p className="mt-1.5 mb-7 text-sm leading-relaxed text-slate-500">
        Choose a strong password of at least 8 characters. You will be signed out on every device.
      </p>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && (
          <Alert tone="error">
            {formError}{' '}
            <Link to="/forgot-password" className="font-semibold underline">
              Request a new link
            </Link>
          </Alert>
        )}
        <TextField
          label="New password"
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          maxLength={72}
          hint="At least 8 characters"
          icon={<Lock />}
          endAdornment={toggle}
          className="h-11 rounded-xl lg:h-11"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          label="Confirm new password"
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          maxLength={72}
          icon={<Lock />}
          className="h-11 rounded-xl lg:h-11"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button
          type="submit"
          size="lg"
          className="mt-6 h-12 w-full rounded-xl shadow-lg shadow-brand-600/25"
          isLoading={reset.isPending}
        >
          Save new password
        </Button>
      </form>
    </>
  );
}

function Notice({
  tone,
  title,
  text,
  action,
}: {
  tone: 'success' | 'warning';
  title: string;
  text: string;
  action: React.ReactNode;
}) {
  const Icon = tone === 'success' ? CircleCheck : TriangleAlert;
  return (
    <div className="text-center">
      <span
        className={
          tone === 'success'
            ? 'mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600'
            : 'mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600'
        }
      >
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <h1 className="mt-4 text-[1.65rem] font-semibold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">{text}</p>
      <div className="mt-6">{action}</div>
    </div>
  );
}
