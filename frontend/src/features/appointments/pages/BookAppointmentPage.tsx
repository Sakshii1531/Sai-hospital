import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Alert, buttonStyles, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { BookingWizard } from '@/features/booking';
import { ForWhomPicker } from '@/features/family';
import { HomeVisitBooking } from '@/features/home-visits';

/**
 * Book anything: a doctor, a video call, a hospital visit, lab tests or a home sample collection,
 * step by step. Visitors can start without an account. A link can choose for them: ?service=…
 * (?type=online for a video call), ?doctorId=…, ?departmentId=…, ?date=…, ?familyMemberId=….
 * ?type=home books a doctor's home visit, which has its own form.
 */
export function BookAppointmentPage() {
  const { search } = useLocation();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const homeVisit = params.get('type') === 'home';

  return (
    <div className="space-y-4 pb-24 lg:space-y-5 lg:pb-0">
      <PageHeader
        title={homeVisit ? 'Book a doctor home visit' : 'Book appointment'}
        description={
          homeVisit
            ? 'Tell us where, choose a doctor who makes home visits and a time. Pay online to confirm.'
            : 'Tell us about the patient, choose a service and a time, then pay to confirm.'
        }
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
      ) : homeVisit ? (
        <HomeVisit />
      ) : (
        // A new link is a new start, with what was already typed.
        <BookingWizard key={search} />
      )}
    </div>
  );
}

function HomeVisit() {
  const { status, user } = useAuth();
  const { pathname, search } = useLocation();
  const [params] = useSearchParams();
  const [familyMemberId, setFamilyMemberId] = useState(params.get('familyMemberId') ?? '');
  if (status === 'loading') return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  return (
    <>
      <p className="text-sm text-slate-600">
        Something else?{' '}
        <Link to="/book-appointment" className="font-medium text-brand-700 hover:underline">
          Book a hospital visit, video call or lab test
        </Link>
      </p>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <ForWhomPicker value={familyMemberId} onChange={setFamilyMemberId} noun="home visit" />
      </div>
      <HomeVisitBooking familyMemberId={familyMemberId} />
    </>
  );
}
