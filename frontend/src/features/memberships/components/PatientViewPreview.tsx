import { Eye } from 'lucide-react';

import { Alert, Button, PageHeader } from '@/components/ui';
import { usePaymentConfig } from '@/features/payments';

import { PATIENT_MEMBERSHIP_PAGE } from '../patient-page';
import { PatientPlanList } from './PatientPlanList';

/** Admin: the patient's Membership page as a patient without a membership sees it. */
export function PatientViewPreview() {
  const config = usePaymentConfig();
  const online = config.data?.onlineEnabled;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] text-slate-600">
        <Eye className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
        <p>
          Preview of the patient app’s Membership page. Only active plans are shown to patients; buttons here
          do nothing.
        </p>
      </div>
      <div className="space-y-6 rounded-lg border border-slate-200 bg-slate-50 p-5">
        <PageHeader {...PATIENT_MEMBERSHIP_PAGE} />
        {config.data && !online && (
          <Alert tone="info">
            Ask at the reception desk to join a plan. Online purchase is not available right now.
          </Alert>
        )}
        <PatientPlanList
          className="xl:grid-cols-2"
          footer={() =>
            online && (
              <Button className="w-full" disabled title="Preview only">
                Buy now
              </Button>
            )
          }
        />
      </div>
    </div>
  );
}
