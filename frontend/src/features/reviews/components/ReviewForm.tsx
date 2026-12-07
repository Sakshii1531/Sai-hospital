import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, SelectField, TextAreaField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { Review } from '@/types/api';

import { useCreateReview, useUpdateReview } from '../api';

const schema = z.object({
  name: z.string().trim().min(2, 'Write the name to show (at least 2 characters)').max(80),
  topic: z.string().trim().max(60),
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().min(10, 'Write the review (at least 10 characters)').max(600),
});

const RATINGS = [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${'★'.repeat(n)} (${n})` }));

export function ReviewForm({ review, onDone }: { review?: Review; onDone: () => void }) {
  const create = useCreateReview();
  const update = useUpdateReview();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: review?.name ?? '',
      topic: review?.topic ?? '',
      rating: review?.rating ?? 5,
      text: review?.text ?? '',
    },
  });

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (review) {
      // "" clears the topic.
      update.mutate({ id: review.id, data: values }, { onSuccess: onDone, onError });
    } else {
      const { topic, ...rest } = values;
      create.mutate({ ...rest, ...(topic && { topic }) }, { onSuccess: onDone, onError });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Alert tone="info">
        Only add real feedback, with the patient’s permission to show it on the website.
      </Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Name shown"
          placeholder="e.g. Anita S."
          hint="First name and initial is enough"
          maxLength={80}
          error={errors.name?.message}
          {...register('name')}
        />
        <TextField
          label="About (optional)"
          placeholder="e.g. Cardiology, Lab tests"
          maxLength={60}
          error={errors.topic?.message}
          {...register('topic')}
        />
      </div>
      <SelectField
        label="Rating"
        options={RATINGS}
        error={errors.rating?.message}
        {...register('rating', { valueAsNumber: true })}
      />
      <TextAreaField
        label="Review"
        rows={5}
        maxLength={600}
        error={errors.text?.message}
        {...register('text')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={review ? 'Save changes' : 'Add review'}
      />
    </form>
  );
}
