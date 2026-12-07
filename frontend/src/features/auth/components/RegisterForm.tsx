import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Check, Lock, Mail, User } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Alert, Button, TextField } from '@/components/ui';
import { LegalLink } from '@/features/legal';
import { useSiteName } from '@/features/settings';
import { applyServerErrors } from '@/lib/form';
import { cn } from '@/lib/cn';

import { useRegister } from '../hooks/use-auth';
import { PASSWORD_RULES, registerSchema, type RegisterFormValues } from '../schemas';
import { AUTH_FIELD, PasswordToggle } from './field';

export function RegisterForm() {
  const registerUser = useRegister();
  const siteName = useSiteName();
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    // Check a field when the user leaves it, then live as they fix it.
    mode: 'onTouched',
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });
  const password = useWatch({ control, name: 'password' });

  const onSubmit = handleSubmit(({ name, email, password, acceptTerms }) => {
    setFormError(null);
    registerUser.mutate(
      { name, email, password, acceptTerms },
      { onError: (error) => setFormError(applyServerErrors(error, setError)) },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3.5">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Full name"
        autoComplete="name"
        autoCapitalize="words"
        placeholder="e.g. Asha Rao"
        maxLength={100}
        icon={<User />}
        className={AUTH_FIELD}
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="you@example.com"
        maxLength={254}
        icon={<Mail />}
        className={AUTH_FIELD}
        error={errors.email?.message}
        {...register('email')}
      />
      <div className="space-y-1.5">
        <TextField
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Create a password"
          maxLength={72}
          icon={<Lock />}
          className={AUTH_FIELD}
          endAdornment={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
          error={errors.password?.message}
          {...register('password')}
        />
        <ul aria-label="Password needs" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {PASSWORD_RULES.map((rule) => {
            const met = rule.test(password);
            return (
              <li
                key={rule.label}
                className={cn('flex items-center gap-1', met ? 'text-emerald-700' : 'text-slate-400')}
              >
                <Check className={cn('size-3.5', !met && 'opacity-40')} aria-hidden="true" />
                {rule.label}
                <span className="sr-only">{met ? '(done)' : '(needed)'}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <TextField
        label="Confirm password"
        type={showPassword ? 'text' : 'password'}
        autoComplete="new-password"
        placeholder="Type it again"
        maxLength={72}
        icon={<Lock />}
        className={AUTH_FIELD}
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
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
      <Button
        type="submit"
        size="lg"
        className="group mt-2 h-12 w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 text-[15px] shadow-lg shadow-brand-600/25"
        isLoading={registerUser.isPending}
      >
        Create account
        {!registerUser.isPending && (
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        )}
      </Button>
    </form>
  );
}
