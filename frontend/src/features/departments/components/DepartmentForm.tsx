import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextAreaField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { clearableText, titleText } from '@/lib/schemas';
import type { Department, Schemas } from '@/types/api';

import { useCreateDepartment, useUpdateDepartment } from '../api';

const schema = z.object({
  name: titleText(2, 80),
  description: clearableText(500),
}) satisfies z.ZodType<Schemas['CreateDepartmentRequest'], unknown>;

export function DepartmentForm({ department, onDone }: { department?: Department; onDone: () => void }) {
  const create = useCreateDepartment();
  const update = useUpdateDepartment();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: department?.name ?? '', description: department?.description ?? '' },
  });

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (department) update.mutate({ id: department.id, data: values }, { onSuccess: onDone, onError });
    else create.mutate(values, { onSuccess: onDone, onError });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField label="Department name" maxLength={80} error={errors.name?.message} {...register('name')} />
      <TextAreaField
        label="Description (optional)"
        maxLength={500}
        error={errors.description?.message}
        {...register('description')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={department ? 'Save changes' : 'Add department'}
      />
    </form>
  );
}
