import { zodResolver } from '@hookform/resolvers/zod';
import { LocateFixed } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, Button, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { phoneNumber, titleText } from '@/lib/schemas';
import type { Branch, Schemas } from '@/types/api';

import { useCreateBranch, useUpdateBranch } from '../api';

/** A text box holding a number, or nothing. */
const coordinate = (max: number) =>
  z
    .string()
    .trim()
    .refine((v) => Math.abs(Number(v)) <= max, `A number from -${max} to ${max}`)
    .transform((v) => (v === '' ? null : Number(v)));

const schema = z
  .object({
    name: titleText(2, 100),
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]{2,12}$/, '2–12 letters, digits or dashes'),
    address: titleText(5, 300),
    city: titleText(2, 60),
    phone: phoneNumber,
    timings: z.string().trim().max(120),
    latitude: coordinate(90),
    longitude: coordinate(180),
    isPrimary: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if ((v.latitude === null) === (v.longitude === null)) return;
    const missing = v.latitude === null ? 'latitude' : 'longitude';
    ctx.addIssue({ code: 'custom', path: [missing], message: 'Enter both, or leave both empty' });
  }) satisfies z.ZodType<Schemas['CreateBranchRequest']>;

type Values = z.input<typeof schema>;

export function BranchForm({ branch, onDone }: { branch?: Branch; onDone: () => void }) {
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: branch?.name ?? '',
      code: branch?.code ?? '',
      address: branch?.address ?? '',
      city: branch?.city ?? '',
      phone: branch?.phone ?? '',
      timings: branch?.timings ?? '',
      latitude: branch?.latitude?.toString() ?? '',
      longitude: branch?.longitude?.toString() ?? '',
      isPrimary: branch?.isPrimary ?? false,
    },
  });
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const setLocation = (latitude: string, longitude: string) => {
    setValue('latitude', latitude, { shouldDirty: true, shouldValidate: true });
    setValue('longitude', longitude, { shouldDirty: true, shouldValidate: true });
  };
  const fillCurrent = () => {
    const failed = () => {
      setLocating(false);
      setLocationError('Could not get your location. Copy it from Google Maps instead.');
    };
    setLocationError(null);
    if (!navigator.geolocation) return failed();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setLocation(coords.latitude.toFixed(6), coords.longitude.toFixed(6));
      },
      failed,
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (branch) update.mutate({ id: branch.id, data: values }, { onSuccess: onDone, onError });
    else create.mutate(values, { onSuccess: onDone, onError });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label="Branch name" maxLength={100} error={errors.name?.message} {...register('name')} />
        <TextField
          label="Code"
          maxLength={12}
          hint="Short ID, e.g. MAIN"
          error={errors.code?.message}
          {...register('code')}
        />
      </div>
      <TextField label="Address" maxLength={300} error={errors.address?.message} {...register('address')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label="City" maxLength={60} error={errors.city?.message} {...register('city')} />
        <TextField
          label="Phone"
          type="tel"
          maxLength={20}
          error={errors.phone?.message}
          {...register('phone')}
        />
      </div>
      <TextField
        label="Timings (optional)"
        placeholder="Mon–Sat, 8 AM – 9 PM"
        hint="Shown to patients when they choose a branch."
        maxLength={120}
        error={errors.timings?.message}
        {...register('timings')}
      />
      <fieldset className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-4">
        <legend className="px-1 text-sm font-medium text-slate-700">Location</legend>
        <p className="text-sm text-slate-500">
          Patients are sent to the branch nearest to them. In Google Maps, right-click the hospital and click
          the numbers at the top to copy them, then paste into Latitude: both boxes fill in.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Latitude"
            placeholder="22.719568"
            error={errors.latitude?.message}
            {...register('latitude')}
            onPaste={(e) => {
              // Google Maps copies "22.719568, 75.857727".
              const pair = e.clipboardData.getData('text').match(/^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*$/);
              if (!pair) return;
              e.preventDefault();
              setLocation(pair[1]!, pair[2]!);
            }}
          />
          <TextField
            label="Longitude"
            placeholder="75.857727"
            error={errors.longitude?.message}
            {...register('longitude')}
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          isLoading={locating}
          onClick={fillCurrent}
          className="max-sm:h-auto max-sm:py-1.5 max-sm:text-left max-sm:whitespace-normal"
        >
          <LocateFixed className="size-4" aria-hidden="true" />
          I&apos;m at this branch now, use my location
        </Button>
        {locationError && <p className="text-sm text-red-600">{locationError}</p>}
        <label className="flex items-start gap-2.5 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" {...register('isPrimary')} />
          <span>
            Main branch
            <span className="block text-slate-500">
              Shown to patients who don&apos;t share their location. Only one branch can be the main one.
            </span>
          </span>
        </label>
      </fieldset>
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={branch ? 'Save changes' : 'Add branch'}
      />
    </form>
  );
}
