import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Mail, MessageSquareText, Phone, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Button, TextField } from '@/components/ui';
import { LegalLink } from '@/features/legal';
import { useSiteName } from '@/features/settings';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import type { Schemas } from '@/types/api';

import { useCompleteSignup, useRequestOtp, useVerifyOtp } from '../hooks/use-auth';
import { mobileSchema, otpCodeSchema, signupDetailsSchema, type SignupDetailsValues } from '../schemas';
import { AUTH_FIELD } from './field';

type OtpSent = Schemas['OtpSent'];

const primaryButton =
  'group h-12 w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 text-[15px] shadow-lg shadow-brand-600/25';

/**
 * Patients sign in (and sign up) with their mobile number:
 * 1. the number → a 6-digit code is texted;
 * 2. the code → a known number is signed in; a new one goes on to
 * 3. name, optional email and the terms → the account is created and signed in.
 * Once signed in, the guest-only route sends them on (back to where they came from).
 */
export function PatientSignIn({ onStepChange }: { onStepChange?: (step: 'mobile' | 'code' | 'details') => void }) {
  const [mobile, setMobile] = useState('');
  const [sent, setSent] = useState<OtpSent | null>(null);
  /** Each code sent starts the code step afresh (empty box, new resend timer). */
  const [sends, setSends] = useState(0);
  const [signup, setSignup] = useState<{ token: string; mobile: string } | null>(null);
  const step = signup ? 'details' : sent ? 'code' : 'mobile';

  useEffect(() => onStepChange?.(step), [step, onStepChange]);

  if (signup) return <DetailsStep signupToken={signup.token} mobile={signup.mobile} />;
  if (sent) {
    return (
      <CodeStep
        key={sends}
        mobile={mobile}
        sent={sent}
        onResent={(result) => {
          setSent(result);
          setSends((n) => n + 1);
        }}
        onChangeNumber={() => setSent(null)}
        onNewUser={(token, display) => setSignup({ token, mobile: display })}
      />
    );
  }
  return (
    <MobileStep
      initial={mobile}
      onSent={(number, result) => {
        setMobile(number);
        setSent(result);
        setSends((n) => n + 1);
      }}
    />
  );
}

function MobileStep({ initial, onSent }: { initial: string; onSent: (mobile: string, sent: OtpSent) => void }) {
  const request = useRequestOtp();
  const [formError, setFormError] = useState<string | null>(null);
  const schema = z.object({ mobile: mobileSchema });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { mobile: initial },
  });

  const onSubmit = handleSubmit(({ mobile }) => {
    setFormError(null);
    request.mutate(
      { mobile },
      {
        onSuccess: (result) => onSent(mobile, result),
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Mobile number"
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="98765 43210"
        maxLength={20}
        autoFocus
        icon={<Phone />}
        className={AUTH_FIELD}
        hint={errors.mobile ? undefined : "We'll text you a 6-digit code to sign in."}
        error={errors.mobile?.message}
        {...register('mobile')}
      />
      <Button type="submit" size="lg" className={primaryButton} isLoading={request.isPending}>
        Get code
        {!request.isPending && (
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        )}
      </Button>
    </form>
  );
}

function CodeStep({
  mobile,
  sent,
  onResent,
  onChangeNumber,
  onNewUser,
}: {
  mobile: string;
  sent: OtpSent;
  onResent: (sent: OtpSent) => void;
  onChangeNumber: () => void;
  onNewUser: (signupToken: string, mobile: string) => void;
}) {
  const verify = useVerifyOtp();
  const resend = useRequestOtp();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const wait = useCountdown(sent);

  const submit = (value: string) => {
    const parsed = otpCodeSchema.safeParse(value);
    if (!parsed.success) return setError('Enter the 6-digit code');
    setError(null);
    verify.mutate(
      { mobile, code: parsed.data },
      {
        onSuccess: (result) => {
          if (result.status === 'new_user') onNewUser(result.signupToken, result.mobile);
        },
        onError: (e) => {
          setError(getErrorMessage(e));
          setCode('');
        },
      },
    );
  };

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(code);
      }}
    >
      <div className="flex items-start gap-3 rounded-xl bg-brand-50/70 p-3 text-sm text-slate-700">
        <MessageSquareText className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" />
        <p>
          We texted a 6-digit code to <span className="font-semibold text-slate-900">{sent.mobile}</span>.{' '}
          <button type="button" onClick={onChangeNumber} className="font-semibold text-brand-700 hover:underline">
            Change
          </button>
        </p>
      </div>

      {sent.devCode && (
        <Alert tone="info" title="Test mode: no SMS is sent">
          Your code is <span className="font-mono font-semibold tracking-widest">{sent.devCode}</span>.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setCode(sent.devCode!);
              submit(sent.devCode!);
            }}
          >
            Use it
          </button>
        </Alert>
      )}

      <TextField
        label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="••••••"
        maxLength={6}
        autoFocus
        value={code}
        className={`${AUTH_FIELD} text-center font-mono text-xl tracking-[0.5em] lg:text-lg`}
        error={error ?? undefined}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          if (error) setError(null);
          // Signs in as soon as the last digit is in (or the phone fills the code from the SMS).
          if (digits.length === 6) submit(digits);
        }}
      />

      <Button type="submit" size="lg" className={primaryButton} isLoading={verify.isPending}>
        Verify and continue
      </Button>

      <p className="text-center text-sm text-slate-600">
        {wait > 0 ? (
          <>Didn't get it? You can ask again in {wait}s.</>
        ) : (
          <button
            type="button"
            disabled={resend.isPending}
            className="font-semibold text-brand-700 hover:underline disabled:opacity-60"
            onClick={() =>
              resend.mutate(
                { mobile },
                {
                  onSuccess: onResent,
                  onError: (e) => setError(getErrorMessage(e)),
                },
              )
            }
          >
            Resend code
          </button>
        )}
      </p>
    </form>
  );
}

/** Seconds until "Resend code" may be used, counting down from when this step appeared. */
function useCountdown(sent: OtpSent) {
  const [wait, setWait] = useState(sent.resendInSeconds);
  useEffect(() => {
    const until = Date.now() + sent.resendInSeconds * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setWait(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [sent]);
  return wait;
}

function DetailsStep({ signupToken, mobile }: { signupToken: string; mobile: string }) {
  const complete = useCompleteSignup();
  const siteName = useSiteName();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SignupDetailsValues>({
    resolver: zodResolver(signupDetailsSchema),
    mode: 'onTouched',
    defaultValues: { name: '', email: '' },
  });

  const onSubmit = handleSubmit(({ name, email }) => {
    setFormError(null);
    complete.mutate(
      { signupToken, name, acceptTerms: true, ...(email && { email }) },
      { onError: (error) => setFormError(applyServerErrors(error, setError)) },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3.5">
      <p className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
        {mobile} is verified. Tell us a little about you to create your account.
      </p>
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Full name"
        autoComplete="name"
        autoCapitalize="words"
        placeholder="e.g. Asha Rao"
        maxLength={100}
        autoFocus
        icon={<User />}
        className={AUTH_FIELD}
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label="Email (optional)"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="you@example.com"
        maxLength={254}
        icon={<Mail />}
        className={AUTH_FIELD}
        hint={errors.email ? undefined : 'For receipts and reports by email.'}
        error={errors.email?.message}
        {...register('email')}
      />
      <div>
        <label className="flex items-start gap-2.5 text-sm text-slate-600">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-brand-600"
            aria-invalid={Boolean(errors.acceptTerms) || undefined}
            aria-describedby={errors.acceptTerms ? 'accept-terms-error' : undefined}
            {...register('acceptTerms')}
          />
          <span>
            I agree to the <LegalLink doc="terms" /> and <LegalLink doc="privacy" />, and consent to {siteName}{' '}
            using my details to provide care.
          </span>
        </label>
        {errors.acceptTerms && (
          <p id="accept-terms-error" className="mt-1 text-xs text-red-700">
            {errors.acceptTerms.message}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" className={`mt-2 ${primaryButton}`} isLoading={complete.isPending}>
        Create account
        {!complete.isPending && (
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        )}
      </Button>
    </form>
  );
}
