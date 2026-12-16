import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { FormActions } from '@/components/data';
import { Alert, SelectField, Switch, TextAreaField, TextField } from '@/components/ui';
import { useStaffOptions } from '@/features/users';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

import { useCreateDoctor, useSetDoctorPhoto, useUpdateDoctor } from '../api';
import { doctorFormSchema, type DoctorFormValues } from './doctor-form-schema';
import { PhotoField, type PhotoChange } from './PhotoField';
import { ScheduleEditor } from './ScheduleEditor';

const toValues = (d?: Doctor): DoctorFormValues => ({
  name: d?.name ?? '',
  email: d?.email ?? '',
  phone: d?.phone ?? '',
  branchId: d?.branch.id ?? '',
  departmentId: d?.department.id ?? '',
  qualification: d?.qualification ?? '',
  specialization: d?.specialization ?? '',
  experienceYears: d?.experienceYears ?? 0,
  consultationFee: d?.consultationFee ?? 500,
  slotMinutes: d?.slotMinutes ?? 15,
  schedule: d?.schedule.map(({ day, start, end }) => ({ day, start, end })) ?? [
    { day: 1, start: '09:00', end: '13:00' },
  ],
  bio: d?.bio ?? '',
  offersVideo: d?.offersVideo ?? false,
  offersHomeVisit: d?.offersHomeVisit ?? false,
  homeVisitSchedule: d?.homeVisitSchedule.map(({ day, start, end }) => ({ day, start, end })) ?? [],
  homeVisitFee: d?.homeVisitFee === undefined ? '' : String(d.homeVisitFee),
  userId: d?.userId ?? '',
});

export function DoctorForm({ doctor, onDone }: { doctor?: Doctor; onDone: () => void }) {
  const create = useCreateDoctor();
  const update = useUpdateDoctor();
  const branches = useBranchOptions();
  const departments = useDepartmentOptions();
  const setPhoto = useSetDoctorPhoto();
  const staff = useStaffOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const [photo, setPhotoChange] = useState<PhotoChange>({ kind: 'keep' });
  // Set once a new doctor is created, so a retry after a failed photo upload updates it
  // instead of creating a second doctor.
  const [savedId, setSavedId] = useState(doctor?.id);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(doctorFormSchema), defaultValues: toValues(doctor) });
  const name = useWatch({ control, name: 'name' });
  const homeVisits = useWatch({ control, name: 'offersHomeVisit' });

  const onSubmit = handleSubmit(async (values) => {
    if (photo.kind === 'cropping') {
      setFormError('Apply or cancel the photo crop before saving.');
      return;
    }
    setFormError(null);
    let id = savedId;
    try {
      id = id ? (await update.mutateAsync({ id, data: values })).id : (await create.mutateAsync(values)).id;
      setSavedId(id);
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
      return;
    }
    if (photo.kind !== 'keep') {
      try {
        await setPhoto.mutateAsync({ id, file: photo.kind === 'new' ? photo.file : null });
      } catch (error) {
        setFormError(`Doctor details saved, but the photo was not: ${getErrorMessage(error)}`);
        return;
      }
    }
    onDone();
  });

  const num = { valueAsNumber: true } as const;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError && <Alert tone="error">{formError}</Alert>}
      <PhotoField
        name={name}
        currentUrl={mediaUrl(doctor?.photoUrl)}
        value={photo}
        onChange={setPhotoChange}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Full name"
          maxLength={100}
          placeholder="Dr. Asha Rao"
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="Qualification"
          maxLength={150}
          placeholder="MBBS, MD"
          error={errors.qualification?.message}
          {...register('qualification')}
        />
        <SelectField
          label="Branch"
          placeholder="Choose branch"
          options={branches}
          error={errors.branchId?.message}
          {...register('branchId')}
        />
        <SelectField
          label="Department"
          placeholder="Choose department"
          options={departments}
          error={errors.departmentId?.message}
          {...register('departmentId')}
        />
        <TextField
          label="Specialization (optional)"
          maxLength={150}
          error={errors.specialization?.message}
          {...register('specialization')}
        />
        <TextField
          label="Experience (years)"
          type="number"
          min={0}
          error={errors.experienceYears?.message}
          {...register('experienceYears', num)}
        />
        <TextField
          label="Consultation fee (₹)"
          type="number"
          min={0}
          error={errors.consultationFee?.message}
          {...register('consultationFee', num)}
        />
        <TextField
          label="Slot length (minutes)"
          type="number"
          min={5}
          step={5}
          error={errors.slotMinutes?.message}
          {...register('slotMinutes', num)}
        />
        <TextField
          label="Email (optional)"
          maxLength={254}
          type="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <TextField
          label="Phone (optional)"
          type="tel"
          maxLength={20}
          error={errors.phone?.message}
          {...register('phone')}
        />
      </div>
      <ScheduleEditor control={control} register={register} errors={errors} />
      <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-900">Online video consultations</legend>
        <Controller
          control={control}
          name="offersVideo"
          render={({ field }) => (
            <label className="flex items-center justify-between gap-3 text-sm text-slate-700">
              <span>
                Takes video consultations
                <span className="block text-xs text-slate-500">
                  Patients can book online video slots in the same hours as clinic visits.
                </span>
              </span>
              <Switch checked={field.value} onChange={field.onChange} label="Takes video consultations" />
            </label>
          )}
        />
        {/* Controlled: the account list loads after the form opens, and an uncontrolled select
            would show (and save) "Not linked" for a linked account whose option wasn't there yet. */}
        <Controller
          control={control}
          name="userId"
          render={({ field }) => (
            <SelectField
              label="Admin panel account"
              placeholder="Not linked"
              hint="The staff account the doctor signs in with to run video consultations and write prescriptions. Its role needs the “Run video consultations” permission."
              options={
                field.value && !staff.some((o) => o.value === field.value)
                  ? [...staff, { value: field.value, label: 'Linked account (loading…)' }]
                  : staff
              }
              error={errors.userId?.message}
              name={field.name}
              ref={field.ref}
              value={field.value ?? ''}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </fieldset>
      <fieldset className="space-y-3 rounded-lg border border-slate-200 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-900">Home visits (house calls)</legend>
        <Controller
          control={control}
          name="offersHomeVisit"
          render={({ field }) => (
            <label className="flex items-center justify-between gap-3 text-sm text-slate-700">
              <span>
                Makes home visits
                <span className="block text-xs text-slate-500">
                  Patients whose address the branch serves can book a home visit with this doctor, in the
                  hours below.
                </span>
              </span>
              <Switch checked={field.value ?? false} onChange={field.onChange} label="Makes home visits" />
            </label>
          )}
        />
        {homeVisits && (
          <>
            <ScheduleEditor
              control={control}
              register={register}
              errors={errors}
              name="homeVisitSchedule"
              legend="Weekly home-visit hours (apart from the OPD hours)"
              empty="No home-visit hours yet: patients can't book a home visit with this doctor."
            />
            <TextField
              label="Doctor's home-visit fee (₹, optional)"
              inputMode="numeric"
              placeholder="Area or standard fee"
              hint="Charged on top of the consultation fee. Leave empty to use the area's or the hospital's fee (Home visits › Settings)."
              error={errors.homeVisitFee?.message}
              {...register('homeVisitFee')}
            />
          </>
        )}
      </fieldset>
      <TextAreaField
        label="Bio (optional)"
        maxLength={1000}
        error={errors.bio?.message}
        {...register('bio')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending || setPhoto.isPending}
        submitLabel={doctor ? 'Save changes' : 'Add doctor'}
      />
    </form>
  );
}
