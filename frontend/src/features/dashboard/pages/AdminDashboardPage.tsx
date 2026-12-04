import { CalendarPlus } from 'lucide-react';
import { Link } from 'react-router';

import { FilterSelect } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles, PageHeader } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/lib/format';

import { useAdminOverview } from '../api';
import { DoctorsToday, KpiCards, RevenueToday, TodayAppointments } from '../components/OverviewWidgets';

export function AdminDashboardPage() {
  const { get, set } = useListParams();
  const branches = useBranchOptions();
  const branchId = orUndefined(get('branchId'));
  const overview = useAdminOverview(branchId);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hospital overview"
        description={
          overview.data
            ? formatDate(overview.data.date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })
            : undefined
        }
        actions={
          <>
            {branches.length > 1 && (
              <FilterSelect
                label="All branches"
                value={get('branchId')}
                onChange={(id) => set({ branchId: id })}
                options={branches}
              />
            )}
            <Link to="/admin/appointments" className={buttonStyles()}>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Appointments
            </Link>
          </>
        }
      />

      <QueryState query={overview}>
        {(data) => (
          <div className="space-y-6">
            <KpiCards kpis={data.kpis} revenueToday={data.revenueToday} />
            <div className="flex flex-col gap-5 xl:flex-row xl:items-start">
              <div className="min-w-0 xl:flex-[2]">
                <TodayAppointments items={data.todayAppointments} />
              </div>
              <div className="flex flex-col gap-5 xl:flex-1">
                <DoctorsToday doctors={data.doctorsToday} />
                <RevenueToday revenue={data.revenueToday} />
              </div>
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}
