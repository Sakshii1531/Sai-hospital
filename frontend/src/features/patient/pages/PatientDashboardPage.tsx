import { QueryState } from '@/components/feedback';
import { useAuth } from '@/features/auth';

import {
  Billing,
  LabReports,
  NextAppointmentCard,
  Prescriptions,
  QuickActions,
  UpcomingAppointments,
} from '../components/DashboardWidgets';
import { usePatientOverview } from '../hooks/use-patient';

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export function PatientDashboardPage() {
  const { user } = useAuth();
  const overview = usePatientOverview();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {greeting()}, {user?.name.split(' ')[0]}
        </h1>
        <p className="mt-1 text-sm text-slate-600">Here's your health at a glance</p>
      </div>

      <QueryState query={overview}>
        {(data) => (
          <div className="space-y-6">
            <div className="flex flex-col gap-5 xl:flex-row">
              <div className="xl:flex-[2]">
                <NextAppointmentCard appointment={data.nextAppointment} />
              </div>
              <div className="xl:flex-1">
                <QuickActions />
              </div>
            </div>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              <UpcomingAppointments items={data.upcomingAppointments} />
              <LabReports items={data.labReports} />
              <Prescriptions items={data.prescriptions} />
              <Billing billing={data.billing} />
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}
