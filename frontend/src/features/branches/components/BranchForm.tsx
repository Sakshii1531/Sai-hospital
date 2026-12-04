import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { Branch, Schemas } from '@/types/api';

import { useCreateBranch, useUpdateBranch } from '../api';

const schema = z.object({
  name: z.string().trim().min(2, 'Required').max(100),
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{2,12}$/, '2–12 letters, digits or dashes'),
  address: z.string().trim().min(5, 'Enter the full address').max(300),
  city: z.string().trim().min(2, 'Required').max(60),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,20}$/, 'Invalid phone number'),
}) satisfies z.ZodType<Schemas['CreateBranchRequest']>;

type Values = z.infer<typeof schema>;

export function BranchForm({ branch, onDone }: { branch?: Branch; onDone: () => void }) {
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: branch ?? { name: '', code: '', address: '', city: '', phone: '' },
  });

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (branch) update.mutate({ id: branch.id, data: values }, { onSuccess: onDone, onError });
    else create.mutate(values, { onSuccess: onDone, onError });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField label="Branch name" error={errors.name?.message} {...register('name')} />
        <TextField
          label="Code"
          hint="Short ID, e.g. MAIN"
          error={errors.code?.message}
          {...register('code')}
        />
      </div>
      <TextField label="Address" error={errors.address?.message} {...register('address')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label="City" error={errors.city?.message} {...register('city')} />
        <TextField label="Phone" type="tel" error={errors.phone?.message} {...register('phone')} />
      </div>
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={branch ? 'Save changes' : 'Add branch'}
      />
    </form>
  );
}
