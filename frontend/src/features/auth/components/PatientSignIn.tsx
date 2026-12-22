import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, ChevronDown, Mail, MessageSquareText, Phone, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Alert, Button, TextField } from '@/components/ui';
import { LegalLink } from '@/features/legal';
import { useSiteName } from '@/features/settings';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import type { Schemas } from '@/types/api';

import { useCompleteSignup, useRequestOtp, useVerifyOtp } from '../hooks/use-auth';
import { COUNTRIES, countryOf, tenDigits, toApiMobile } from '../countries';
import {
  mobileFormSchema,
  otpCodeSchema,
  signupDetailsSchema,
  type MobileFormValues,
  type SignupDetailsValues,
} from '../schemas';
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
export function PatientSignIn({
  onStepChange,
  initialMobile = '',
  initialName = '',
}: {
  onStepChange?: (step: 'mobile' | 'code' | 'details') => void;
  /** Already typed elsewhere (the booking form): an Indian mobile and the person's name. */
  initialMobile?: string;
  initialName?: string;
}) {
  const [number, setNumber] = useState<MobileFormValues>({ country: 'IN', mobile: initialMobile });
  const [sent, setSent] = useState<OtpSent | null>(null);
  /** Each code sent starts the code step afresh (empty box, new resend timer). */
  const [sends, setSends] = useState(0);
  const [signup, setSignup] = useState<{ token: string; mobile: string } | null>(null);
  const step = signup ? 'details' : sent ? 'code' : 'mobile';

  useEffect(() => onStepChange?.(step), [step, onStepChange]);

  if (signup)
    return <DetailsStep signupToken={signup.token} mobile={signup.mobile} initialName={initialName} />;
  if (sent) {
    return (
      <CodeStep
        key={sends}
        mobile={toApiMobile(number.country, number.mobile)}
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
      initial={number}
      onSent={(entered, result) => {
        setNumber(entered);
        setSent(result);
        setSends((n) => n + 1);
      }}
    />
  );
}

function MobileStep({
  initial,
  onSent,
}: {
  initial: MobileFormValues;
  onSent: (number: MobileFormValues, sent: OtpSent) => void;
}) {
  const request = useRequestOtp();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<MobileFormValues>({ resolver: zodResolver(mobileFormSchema), defaultValues: initial });
  const [country, setCountry] = useState(countryOf(initial.country));
  const countryField = register('country');
  const mobileField = register('mobile');

  const onSubmit = handleSubmit((number) => {
    setFormError(null);
    request.mutate(
      { mobile: toApiMobile(number.country, number.mobile) },
      {
        onSuccess: (result) => onSent(number, result),
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="flex items-start gap-2">
        <div className="shrink-0 space-y-1.5">
          <label htmlFor="sign-in-country" className="block text-[13px] font-medium text-slate-700">
            Country code
          </label>
          {/* The list shows full names; closed, only the short code, so the number keeps its room. */}
          <div className="relative">
            <div
              aria-hidden="true"
              className={`${AUTH_FIELD} flex w-28 items-center justify-between border px-3 font-medium text-slate-900 shadow-xs`}
            >
              {country.iso} +{country.code}
              <ChevronDown className="size-4 text-slate-400" />
            </div>
            <select
              id="sign-in-country"
              autoComplete="off"
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              {...countryField}
              onChange={(e) => {
                void countryField.onChange(e);
                setCountry(countryOf(e.target.value));
              }}
            >
              {COUNTRIES.map((c) => (
                <option key={c.iso} value={c.iso}>
                  {c.name} (+{c.code})
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500" />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <TextField
            label="Mobile number"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="10-digit number"
            autoFocus
            icon={<Phone />}
            className={AUTH_FIELD}
            error={errors.mobile?.message}
            {...mobileField}
            onChange={(e) => {
              setValue('mobile', tenDigits(e.target.value, countryOf(getValues('country')).code), {
                shouldValidate: Boolean(errors.mobile),
              });
            }}
          />
        </div>
      </div>
      {!errors.mobile && <p className="text-sm text-slate-500">We'll text you a 6-digit code to sign in.</p>}
      <Button type="submit" size="lg" className={primaryButton} isLoading={request.isPending}>
        Get code
        {!request.isPending && (
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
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
          <button
            type="button"
            onClick={onChangeNumber}
            className="font-semibold text-brand-700 hover:underline"
          >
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

function DetailsStep({
  signupToken,
  mobile,
  initialName,
}: {
  signupToken: string;
  mobile: string;
  initialName: string;
}) {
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
    defaultValues: { name: initialName, email: '' },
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
            I agree to the <LegalLink doc="terms" /> and <LegalLink doc="privacy" />, and consent to{' '}
            {siteName} using my details to provide care.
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
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        )}
      </Button>
    </form>
  );
}
