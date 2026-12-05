import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, TextAreaField, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import type { Faq, Schemas } from '@/types/api';

import { useCreateFaq, useUpdateFaq } from '../api';

const schema = z.object({
  question: z.string().trim().min(5, 'Write the question (at least 5 characters)').max(200),
  answer: z.string().trim().min(2, 'Write the answer').max(2000),
}) satisfies z.ZodType<Schemas['CreateFaqRequest'], unknown>;

export function FaqForm({ faq, onDone }: { faq?: Faq; onDone: () => void }) {
  const create = useCreateFaq();
  const update = useUpdateFaq();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { question: faq?.question ?? '', answer: faq?.answer ?? '' },
  });

  const onSubmit = handleSubmit((values) => {
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (faq) update.mutate({ id: faq.id, data: values }, { onSuccess: onDone, onError });
    else create.mutate(values, { onSuccess: onDone, onError });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Question"
        placeholder="e.g. How do I book an appointment?"
        maxLength={200}
        error={errors.question?.message}
        {...register('question')}
      />
      <TextAreaField
        label="Answer"
        rows={6}
        maxLength={2000}
        error={errors.answer?.message}
        {...register('answer')}
      />
      <FormActions
        onCancel={onDone}
        isPending={create.isPending || update.isPending}
        submitLabel={faq ? 'Save changes' : 'Add question'}
      />
    </form>
  );
}
