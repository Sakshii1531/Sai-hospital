import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';

import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';

import { useAdminLogin } from '../hooks/use-auth';
import { loginSchema, type LoginFormValues } from '../schemas';
import { AUTH_FIELD, PasswordToggle } from './field';

/**
 * The admin console's sign-in: hospital staff, with email and password. (Patients sign in on
 * the website with their mobile number: see PatientSignIn.)
 */
export function LoginForm() {
  const login = useAdminLogin();
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    // Check a field when the user leaves it, then live as they fix it.
    mode: 'onTouched',
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    login.mutate(values, { onError: (error) => setFormError(applyServerErrors(error, setError)) });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        maxLength={254}
        inputMode="email"
        placeholder="you@example.com"
        icon={<Mail />}
        className={AUTH_FIELD}
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label="Password"
        type={showPassword ? 'text' : 'password'}
        autoComplete="current-password"
        maxLength={72}
        placeholder="Enter your password"
        icon={<Lock />}
        labelAction={
          <Link
            to="/forgot-password"
            className="text-[13px] font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Forgot password?
          </Link>
        }
        className={AUTH_FIELD}
        endAdornment={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        error={errors.password?.message}
        {...register('password')}
      />
      <Button
        type="submit"
        size="lg"
        className="group mt-5 h-12 w-full rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 text-[15px] shadow-lg shadow-brand-600/25"
        isLoading={login.isPending}
      >
        Sign in
        {!login.isPending && (
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        )}
      </Button>
    </form>
  );
}
