import { useCallback, useState } from 'react';

import { Modal, Spinner } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import type { Appointment } from '@/types/api';

import { useUpdateVisit, useVisit } from '../api';
import { VisitEditor } from './VisitEditor';

/** The doctor writes or changes a finished visit's prescription: just the form, nothing else. */
export function WritePrescriptionDialog({
  appointment: a,
  onSaved,
  onClose,
}: {
  appointment: Appointment;
  onSaved?: () => void;
  onClose: () => void;
}) {
  const visit = useVisit(a.id);
  const update = useUpdateVisit();
  const [dirty, setDirty] = useState(false);
  const onDirty = useCallback((value: boolean) => setDirty(value), []);

  const close = () => {
    if (update.isPending) return;
    if (!dirty || window.confirm('Close without saving? What you typed will be lost.')) onClose();
  };
  const v = visit.data;
  const title = `${v?.prescription ? 'Edit' : 'Write'} prescription: ${a.forMember?.name ?? a.patient.name}`;

  return (
    <Modal open onClose={close} title={title} size="lg">
      {visit.isPending ? (
        <Spinner className="size-5 text-brand-600" />
      ) : (
        <VisitEditor
          saved={v?.prescription}
          savedNotes={v?.doctorNotes}
          symptoms={a.notes}
          branchId={a.branch.id}
          pending={update.isPending}
          error={update.isError ? getErrorMessage(update.error) : null}
          onCancel={close}
          onDirty={onDirty}
          actions={[
            {
              label: 'Save prescription',
              run: (input) =>
                update.mutate(
                  { id: a.id, ...input },
                  {
                    onSuccess: () => {
                      onSaved?.();
                      onClose();
                    },
                  },
                ),
            },
          ]}
        />
      )}
    </Modal>
  );
}
