import { QueryState } from '@/components/feedback';
import { Modal } from '@/components/ui';
import { PrescriptionView } from '@/features/teleconsult';

import { appointmentsApi, useVisit } from '../api';

/** Opens a modal card showing the visit's digital prescription and PDF download. */
export function PrescriptionModal({
  appointmentId,
  bookTests = true,
  onClose,
}: {
  appointmentId: string | null;
  /** The patient's one-tap lab booking; off for staff. */
  bookTests?: boolean;
  onClose: () => void;
}) {
  const query = useVisit(appointmentId ?? '', { enabled: Boolean(appointmentId) });
  return (
    <Modal open={Boolean(appointmentId)} onClose={onClose} title="Prescription" size="lg">
      {appointmentId && (
        <QueryState query={query}>
          {(visit) =>
            visit.prescription ? (
              <PrescriptionView
                prescription={visit.prescription}
                bookTests={bookTests}
                onDownload={() => appointmentsApi.downloadPrescription(visit.appointment.id)}
                onView={() => appointmentsApi.viewPrescription(visit.appointment.id)}
              />
            ) : (
              <p className="text-sm text-slate-600">No prescription was written in the app for this visit.</p>
            )
          }
        </QueryState>
      )}
    </Modal>
  );
}
