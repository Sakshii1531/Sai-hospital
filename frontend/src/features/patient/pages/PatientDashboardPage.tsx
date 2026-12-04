import { QueryState } from '@/components/feedback';
import { useMyAppointments } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useMyLabOrders } from '@/features/lab-orders';
import { useActiveMembership, usePlans } from '@/features/memberships';
import { formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';

import {
  MembershipSummary,
  NextAppointmentCard,
  ProfilePrompt,
  QuickActions,
  RecentLabOrders,
  UpcomingVisits,
} from '../components/DashboardWidgets';

const greeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    ),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export function PatientDashboardPage() {
  const { user } = useAuth();
  const upcoming = useMyAppointments({ page: 1, limit: 5, scope: 'upcoming' });
  const labOrders = useMyLabOrders({ page: 1, limit: 3 });
  const membership = useActiveMembership();
  const plans = usePlans({ page: 1, limit: 10, isActive: 'true' });
  const cheapest = plans.data?.items.length ? Math.min(...plans.data.items.map((p) => p.price)) : undefined;

  return (
    <div className="space-y-5 lg:space-y-6">
      <div>
        <p className="text-sm text-slate-500">
          {formatDate(hospitalToday(), { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {greeting()}, {user?.name.split(' ')[0]}
        </h1>
      </div>

      <QueryState query={upcoming}>
        {({ items }) => {
          const active = items.filter((a) => a.status === 'booked' || a.status === 'checked_in');
          const [next, ...rest] = active;
          return (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-6">
              <div className="space-y-5 lg:col-span-2 lg:space-y-6">
                <NextAppointmentCard appointment={next} />
                <QuickActions />
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:gap-6">
                  <UpcomingVisits items={rest} />
                  <RecentLabOrders items={labOrders.data?.items ?? []} />
                </div>
              </div>
              <div className="space-y-3">
                <MembershipSummary membership={membership} cheapestPlan={cheapest} />
                {user && <ProfilePrompt user={user} />}
              </div>
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}
