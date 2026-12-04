import { AlertTriangle, UserPlus } from 'lucide-react';

import { QueryState } from '@/components/feedback';
import { Button } from '@/components/ui';

import { BedOccupancy, DoctorsOnDuty, KpiCards, TodayAppointments } from '../components/OverviewWidgets';
import { useAdminOverview } from '../hooks/use-admin-overview';

export function AdminDashboardPage() {
  const overview = useAdminOverview();
  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Hospital overview</h1>
          <p className="mt-1 text-sm text-slate-600">{today}</p>
        </div>
        <Button>
          <UserPlus className="size-4" aria-hidden="true" />
          Register patient
        </Button>
      </div>

      <QueryState query={overview}>
        {(data) => {
          const fullWards = data.wards.filter((w) => w.total - w.occupied <= 2);
          return (
            <div className="space-y-6">
              {fullWards.length > 0 && (
                <div
                  role="status"
                  className="flex items-center gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900"
                >
                  <AlertTriangle className="size-4 shrink-0 text-orange-700" aria-hidden="true" />
                  <span>
                    <strong>Nearly full:</strong>{' '}
                    {fullWards.map((w) => `${w.name} (${w.total - w.occupied} left)`).join(', ')}
                  </span>
                </div>
              )}
              <KpiCards kpis={data.kpis} />
              <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
                <div className="min-w-0 xl:flex-[2]">
                  <TodayAppointments items={data.appointments} />
                </div>
                <div className="flex flex-col gap-5 xl:flex-1">
                  <BedOccupancy wards={data.wards} />
                  <DoctorsOnDuty doctors={data.doctors} />
                </div>
              </div>
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}
