import { zodResolver } from '@hookform/resolvers/zod';
import {
  CalendarDays,
  HeartPulse,
  KeyRound,
  LogOut,
  Mail,
  MonitorSmartphone,
  Phone,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert, Avatar, Button, PageHeader, SelectField, TextAreaField, TextField } from '@/components/ui';
import { useAuth, useChangePassword, useLogout, useLogoutAll, useUpdateProfile } from '@/features/auth';
import { applyServerErrors } from '@/lib/form';
import { formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { User } from '@/types/api';

const GENDERS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => ({ value: g, label: g }));

const phone = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\+?[\d\s-]{7,20}$/.test(v), 'Enter a valid phone number');

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(100),
  phone,
  dateOfBirth: z
    .string()
    .refine((v) => v === '' || (v >= '1900-01-01' && v <= hospitalToday()), 'Enter a real date'),
  gender: z.enum(['', 'female', 'male', 'other']),
  bloodGroup: z.enum(['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  address: z.string().trim().max(300),
  emergencyContactName: z.string().trim().max(100),
  emergencyContactPhone: phone,
});
type ProfileValues = z.infer<typeof profileSchema>;

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'At least 8 characters').max(72),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'The passwords do not match',
    path: ['confirmPassword'],
  });
type PasswordValues = z.infer<typeof passwordSchema>;

function Section({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="flex items-start gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <Icon className="size-[18px]" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
          {description && <p className="text-sm text-slate-500">{description}</p>}
        </div>
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

const toValues = (u: User): ProfileValues => ({
  name: u.name,
  phone: u.phone ?? '',
  dateOfBirth: u.dateOfBirth ?? '',
  gender: u.gender ?? '',
  bloodGroup: u.bloodGroup ?? '',
  address: u.address ?? '',
  emergencyContactName: u.emergencyContactName ?? '',
  emergencyContactPhone: u.emergencyContactPhone ?? '',
});

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateProfile();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: toValues(user) });

  const onSubmit = handleSubmit((values) => {
    setMessage(null);
    update.mutate(values, {
      onSuccess: (saved) => {
        reset(toValues(saved));
        setMessage({ tone: 'success', text: 'Your profile is saved.' });
      },
      onError: (error) => {
        const text = applyServerErrors(error, setError);
        if (text) setMessage({ tone: 'error', text });
      },
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 lg:space-y-5">
      <Section
        icon={UserRound}
        title="Personal details"
        description="Used on your appointments and receipts."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <TextField
              label="Full name"
              autoComplete="name"
              error={errors.name?.message}
              {...register('name')}
            />
          </div>
          <TextField
            label="Mobile number"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="+91 98765 43210"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <TextField
            label="Date of birth"
            type="date"
            max={hospitalToday()}
            autoComplete="bday"
            error={errors.dateOfBirth?.message}
            {...register('dateOfBirth')}
          />
          <SelectField
            label="Gender"
            placeholder="Prefer not to say"
            options={GENDERS}
            {...register('gender')}
          />
          <SelectField
            label="Blood group"
            placeholder="Not known"
            options={BLOOD_GROUPS}
            {...register('bloodGroup')}
          />
          <div className="sm:col-span-2">
            <TextAreaField
              label="Address"
              rows={2}
              autoComplete="street-address"
              error={errors.address?.message}
              {...register('address')}
            />
          </div>
        </div>
      </Section>

      <Section
        icon={HeartPulse}
        title="Emergency contact"
        description="Who we call if you need help during a visit."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Contact name"
            error={errors.emergencyContactName?.message}
            {...register('emergencyContactName')}
          />
          <TextField
            label="Contact number"
            type="tel"
            inputMode="tel"
            error={errors.emergencyContactPhone?.message}
            {...register('emergencyContactPhone')}
          />
        </div>
      </Section>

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
          Save profile
        </Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const change = useChangePassword();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema) });

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) => {
    setMessage(null);
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          reset();
          setMessage({ tone: 'success', text: 'Password changed. Other devices have been signed out.' });
        },
        onError: (error) => {
          const text = applyServerErrors(error, setError);
          if (text) setMessage({ tone: 'error', text });
        },
      },
    );
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <TextField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
      </div>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" isLoading={change.isPending}>
          <KeyRound className="size-4" aria-hidden="true" />
          Change password
        </Button>
      </div>
    </form>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  const logout = useLogout();
  const logoutAll = useLogoutAll();
  if (!user) return null;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        hideTitleOnMobile
        title="My profile"
        description="Your details, health information and account security."
      />

      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 text-center sm:flex-row sm:text-left">
        <Avatar name={user.name} size="xl" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-slate-900">{user.name}</p>
          <p className="flex items-center justify-center gap-1.5 text-sm text-slate-500 sm:justify-start">
            <Mail className="size-4" aria-hidden="true" />
            {user.email}
          </p>
          <div className="mt-1.5 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-500 sm:justify-start">
            {user.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3.5" aria-hidden="true" />
                {user.phone}
              </span>
            )}
            {user.bloodGroup && (
              <span className="inline-flex items-center gap-1">
                <HeartPulse className="size-3.5" aria-hidden="true" />
                Blood group {user.bloodGroup}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              Patient since {formatDate(user.createdAt, { month: 'short', year: 'numeric' })}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
        <div className="lg:col-span-3">
          <ProfileForm user={user} />
        </div>
        <div className="space-y-4 lg:col-span-2 lg:space-y-5">
          <Section
            icon={ShieldCheck}
            title="Password"
            description="Changing it signs out your other devices."
          >
            <PasswordForm />
          </Section>
          <Section icon={MonitorSmartphone} title="Sessions">
            <div className="space-y-2">
              <Button
                variant="secondary"
                className="w-full"
                isLoading={logout.isPending}
                onClick={() => logout.mutate()}
              >
                <LogOut className="size-4" aria-hidden="true" />
                Sign out
              </Button>
              <Button
                variant="ghost"
                className="w-full text-red-700 hover:bg-red-50"
                isLoading={logoutAll.isPending}
                onClick={() => {
                  if (window.confirm('Sign out on every device, including this one?')) logoutAll.mutate();
                }}
              >
                Sign out of all devices
              </Button>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
