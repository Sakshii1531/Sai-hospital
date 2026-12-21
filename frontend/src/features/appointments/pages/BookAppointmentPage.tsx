import { Link, useLocation } from 'react-router';

import { Alert, buttonStyles, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { BookingWizard } from '@/features/booking';

/**
 * Book anything: a hospital visit, a doctor's home visit, a video call, lab tests or a home sample
 * collection, step by step. Visitors can start without an account. A link can choose for them:
 * ?service=… (?type=online for a video call, ?type=home for a home visit), ?doctorId=…,
 * ?departmentId=…, ?date=…, ?familyMemberId=….
 */
export function BookAppointmentPage() {
  const { search } = useLocation();
  const { user } = useAuth();

  return (
    <div className="space-y-4 pb-24 lg:space-y-5 lg:pb-0">
      <PageHeader
        title="Book appointment"
        description="Tell us about the patient, choose a service and a time, then pay to confirm."
      />
      {user && user.role !== 'patient' ? (
        <Alert
          tone="info"
          title="You are signed in as staff"
          action={
            <Link to="/admin/front-desk" className={buttonStyles({ size: 'sm' })}>
              Open the front desk
            </Link>
          }
        >
          Bookings for patients are made at the front desk.
        </Alert>
      ) : (
        // A new link is a new start, with what was already typed.
        <BookingWizard key={search} />
      )}
    </div>
  );
}
