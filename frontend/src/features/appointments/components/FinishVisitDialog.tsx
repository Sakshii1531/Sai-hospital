import { BellRing, CheckCircle2 } from 'lucide-react';
import { useCallback, useState } from 'react';

import { Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import type { Appointment, Visit } from '@/types/api';

import { useFinishVisit, useVisit } from '../api';
import { PatientHistory } from './PatientHistory';
import { VisitEditor, type VisitInput } from './VisitEditor';

const whoFor = (a: Appointment) => a.forMember?.name ?? a.patient.name;

/** The doctor ends a visit: prescription and notes, then done, and the next patient in if they like. */
export function FinishVisitDialog({
  appointment: a,
  next,
  onFinished,
  onClose,
}: {
  appointment: Appointment;
  next?: Appointment;
  onFinished: (visit: Visit, callNext: boolean) => void;
  onClose: () => void;
}) {
  const finish = useFinishVisit();
  // A prescription may have been written already, during the visit.
  const visit = useVisit(a.id);
  /** Asked for only once opened. */
  const [history, setHistory] = useState(false);
  const [dirty, setDirty] = useState(false);
  const onDirty = useCallback((value: boolean) => setDirty(value), []);

  const close = () => {
    if (finish.isPending) return;
    if (!dirty || window.confirm('Close without saving? What you typed will be lost.')) onClose();
  };
  const run = (callNext: boolean) => (input: VisitInput) =>
    finish.mutate({ id: a.id, ...input }, { onSuccess: (done) => onFinished(done, callNext) });

  const icon = <CheckCircle2 className="size-4" aria-hidden="true" />;
  return (
    <Modal open onClose={close} title={`Finish visit: #${a.token} ${whoFor(a)}`} size="lg">
      <details className="mb-5" onToggle={(e) => e.currentTarget.open && setHistory(true)}>
        <summary className="cursor-pointer text-sm font-medium text-brand-700 hover:underline">
          Medical history
        </summary>
        {history && <PatientHistory visitId={a.id} className="mt-3" />}
      </details>
      {!visit.isPending && (
        <VisitEditor
          saved={visit.data?.prescription}
          savedNotes={visit.data?.doctorNotes}
          symptoms={a.notes}
          branchId={a.branch.id}
          pending={finish.isPending}
          error={finish.isError ? getErrorMessage(finish.error) : null}
          onCancel={close}
          onDirty={onDirty}
          actions={[
            { label: 'Finish visit', icon, run: run(false) },
            ...(next
              ? [
                  {
                    label: `Finish and call #${next.token} in`,
                    icon: <BellRing className="size-4" aria-hidden="true" />,
                    run: run(true),
                  },
                ]
              : []),
          ]}
        />
      )}
    </Modal>
  );
}
