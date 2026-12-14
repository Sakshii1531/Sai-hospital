import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import type { Prescription } from '@/types/api';

import { useSavePrescription } from '../api';
import { PrescriptionFields } from './PrescriptionFields';
import { prescriptionDefaults, prescriptionFormSchema } from './prescription-form-schema';

/** The doctor writes (or revises) the digital prescription. Saving notifies the patient. */
export function PrescriptionForm({
  consultationId,
  saved,
  symptoms,
  branchId,
  onSaved,
}: {
  consultationId: string;
  saved?: Prescription;
  symptoms: string;
  branchId: string;
  onSaved?: () => void;
}) {
  const save = useSavePrescription();
  const form = useForm({
    resolver: zodResolver(prescriptionFormSchema),
    defaultValues: prescriptionDefaults(saved, symptoms),
  });

  const onSubmit = form.handleSubmit((values) =>
    save.mutate(
      { id: consultationId, ...values },
      { onSuccess: () => onSaved?.(), onError: (e) => applyServerErrors(e, form.setError) },
    ),
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <PrescriptionFields form={form} branchId={branchId} />
      {save.isError && <Alert tone="error">{getErrorMessage(save.error)}</Alert>}
      {save.isSuccess && !save.isPending && (
        <Alert tone="success">Prescription saved and shared with the patient.</Alert>
      )}
      <div className="flex justify-end">
        <Button type="submit" isLoading={save.isPending}>
          {saved ? 'Update prescription' : 'Save prescription'}
        </Button>
      </div>
    </form>
  );
}
