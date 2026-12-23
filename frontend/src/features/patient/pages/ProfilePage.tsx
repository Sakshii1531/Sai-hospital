import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarDays, HeartPulse, Mail, Phone, UserRound, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import {
  Alert,
  BirthDateField,
  Button,
  PageHeader,
  SelectField,
  TextAreaField,
  TextField,
} from '@/components/ui';
import { DeleteAccountSection } from '@/features/account';
import { useAuth, useUpdateProfile } from '@/features/auth';
import { applyServerErrors } from '@/lib/form';
import { contactLine, formatDate, formatMobile } from '@/lib/format';
import { birthDate, emailAddress, orEmpty, personName, phoneNumber } from '@/lib/schemas';
import type { User } from '@/types/api';

import { ProfilePhoto } from '../components/ProfilePhoto';

const GENDERS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => ({ value: g, label: g }));

const profileSchema = z.object({
  name: personName,
  email: orEmpty(emailAddress),
  phone: orEmpty(phoneNumber),
  dateOfBirth: orEmpty(birthDate),
  gender: z.enum(['', 'female', 'male', 'other']),
  bloodGroup: z.enum(['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  address: orEmpty(z.string().min(5, 'Enter the full address').max(300)),
  emergencyContactName: orEmpty(personName),
  emergencyContactPhone: orEmpty(phoneNumber),
});
type ProfileValues = z.infer<typeof profileSchema>;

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
  email: u.email ?? '',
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
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    mode: 'onTouched',
    defaultValues: toValues(user),
  });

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
          <div className={user.mobile ? undefined : 'sm:col-span-2'}>
            <TextField
              label="Full name"
              autoComplete="name"
              maxLength={100}
              error={errors.name?.message}
              {...register('name')}
            />
          </div>
          {user.mobile && (
            <TextField
              label="Sign-in mobile"
              value={formatMobile(user.mobile)}
              readOnly
              disabled
              hint="You sign in with a code sent to this number."
            />
          )}
          <TextField
            label="Email (optional)"
            type="email"
            autoComplete="email"
            maxLength={254}
            inputMode="email"
            placeholder="you@example.com"
            hint={errors.email ? undefined : 'For receipts and reports by email.'}
            error={errors.email?.message}
            {...register('email')}
          />
          <TextField
            label="Contact number"
            type="tel"
            autoComplete="tel"
            maxLength={20}
            inputMode="tel"
            placeholder="+91 98765 43210"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <Controller
            control={control}
            name="dateOfBirth"
            render={({ field }) => (
              <BirthDateField label="Date of birth" error={errors.dateOfBirth?.message} {...field} />
            )}
          />
          <SelectField
            label="Gender"
            placeholder="Prefer not to say"
            options={GENDERS}
            error={errors.gender?.message}
            {...register('gender')}
          />
          <SelectField
            label="Blood group"
            placeholder="Not known"
            options={BLOOD_GROUPS}
            error={errors.bloodGroup?.message}
            {...register('bloodGroup')}
          />
          <div className="sm:col-span-2">
            <TextAreaField
              label="Address"
              rows={2}
              autoComplete="street-address"
              maxLength={300}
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
            maxLength={100}
            error={errors.emergencyContactName?.message}
            {...register('emergencyContactName')}
          />
          <TextField
            label="Contact number"
            type="tel"
            inputMode="tel"
            maxLength={20}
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

export function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader title="My profile" description="Your photo, details and health information." />

      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 text-center sm:flex-row sm:text-left">
        <ProfilePhoto user={user} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-slate-900">{user.name}</p>
          <p className="flex items-center justify-center gap-1.5 text-sm text-slate-500 sm:justify-start">
            <Mail className="size-4" aria-hidden="true" />
            {contactLine(user)}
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

      <ProfileForm user={user} />
      <DeleteAccountSection />
    </div>
  );
}
