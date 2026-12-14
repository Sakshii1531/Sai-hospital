import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, BirthDateField, SelectField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { birthDate, orEmpty, personName, phoneNumber } from '@/lib/schemas';

import { useCreateFamilyMember, useUpdateFamilyMember, type FamilyMember } from '../api';
import { GENDER_OPTIONS, RELATION_OPTIONS } from '../labels';

const RELATIONS = ['spouse', 'child', 'parent', 'sibling', 'grandparent', 'other'] as const;

const schema = z.object({
  name: personName,
  relation: z.enum(RELATIONS, 'Choose how they are related to you'),
  dateOfBirth: orEmpty(birthDate),
  gender: z.enum(['', 'male', 'female', 'other']),
  phone: orEmpty(phoneNumber),
});
type Values = z.infer<typeof schema>;

/** Add or edit a family member. `onDone` gets the saved member (e.g. to select it right away). */
export function FamilyMemberForm({
  member,
  onDone,
  onCancel,
}: {
  member?: FamilyMember;
  onDone: (saved: FamilyMember) => void;
  onCancel: () => void;
}) {
  const create = useCreateFamilyMember();
  const update = useUpdateFamilyMember();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      name: member?.name ?? '',
      relation: member?.relation,
      dateOfBirth: member?.dateOfBirth ?? '',
      gender: member?.gender ?? '',
      phone: member?.phone ?? '',
    },
  });

  const onSubmit = handleSubmit((v) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (member) {
      // "" clears a field on the server.
      update.mutate({ id: member.id, ...v }, { onSuccess: onDone, onError });
    } else {
      create.mutate(
        {
          name: v.name,
          relation: v.relation,
          ...(v.dateOfBirth && { dateOfBirth: v.dateOfBirth }),
          ...(v.gender && { gender: v.gender }),
          ...(v.phone && { phone: v.phone }),
        },
        { onSuccess: onDone, onError },
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Full name"
        autoComplete="off"
        autoCapitalize="words"
        maxLength={100}
        placeholder="e.g. Aarav Rao"
        error={errors.name?.message}
        {...register('name')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Relation"
          placeholder="Choose…"
          options={RELATION_OPTIONS}
          error={errors.relation?.message}
          {...register('relation')}
        />
        <SelectField
          label="Gender (optional)"
          placeholder="—"
          options={GENDER_OPTIONS}
          error={errors.gender?.message}
          {...register('gender')}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="dateOfBirth"
          render={({ field }) => (
            <BirthDateField label="Date of birth (optional)" error={errors.dateOfBirth?.message} {...field} />
          )}
        />
        <TextField
          label="Phone (optional)"
          type="tel"
          inputMode="tel"
          maxLength={20}
          placeholder="+91 98765 43210"
          error={errors.phone?.message}
          {...register('phone')}
        />
      </div>
      <FormActions
        onCancel={onCancel}
        isPending={create.isPending || update.isPending}
        submitLabel={member ? 'Save changes' : 'Add family member'}
      />
    </form>
  );
}
