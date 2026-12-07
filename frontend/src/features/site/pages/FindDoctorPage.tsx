import { CalendarCheck, IndianRupee, SearchX, Stethoscope, Users, X } from 'lucide-react';

import { FilterSelect, Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';

import { DoctorCard } from '../components/DoctorCard';
import { BannerChip, PageBanner } from '../components/PageBanner';

/** Public: browse doctors by speciality and branch, then book one. */
export function FindDoctorPage() {
  const { page, get, set } = useListParams();
  const departments = useDepartmentOptions();
  const branches = useBranchOptions();
  const query = useDoctors({
    page,
    limit: 12,
    search: orUndefined(get('search')),
    departmentId: orUndefined(get('departmentId')),
    branchId: orUndefined(get('branchId')),
  });
  const department = departments.find((d) => d.value === get('departmentId'));
  const filtered = Boolean(get('search') || get('departmentId') || get('branchId'));
  const clearFilters = () => set({ search: undefined, departmentId: undefined, branchId: undefined });

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageBanner
        icon={Stethoscope}
        title={department ? `${department.label} specialists` : 'Find a doctor'}
        text="See qualifications, consulting days and fees, then book a visit in about a minute."
      >
        <div className="flex flex-wrap gap-2">
          <BannerChip icon={CalendarCheck}>Live appointment slots</BannerChip>
          <BannerChip icon={IndianRupee}>Fees shown upfront</BannerChip>
        </div>
      </PageBanner>

      {/* Filters */}
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:flex-row sm:items-center sm:gap-3 sm:p-3 [&_label]:w-full [&_select]:h-10 [&_select]:rounded-lg [&_label]:h-10 [&_label]:rounded-lg">
        <div className="min-w-0 flex-1">
          <SearchInput
            value={get('search')}
            onChange={(search) => set({ search })}
            placeholder="Search by doctor name or speciality"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-3">
          <FilterSelect
            label="All specialities"
            value={get('departmentId')}
            onChange={(departmentId) => set({ departmentId })}
            options={departments}
          />
          {branches.length > 1 && (
            <FilterSelect
              label="All branches"
              value={get('branchId')}
              onChange={(branchId) => set({ branchId })}
              options={branches}
            />
          )}
        </div>
      </div>

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <SearchX className="size-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-semibold text-slate-900">No doctors match these filters</p>
            <p className="mt-1 text-sm text-slate-500">Try another speciality or clear the search.</p>
            {filtered && (
              <button
                type="button"
                onClick={clearFilters}
                className={cn(buttonStyles({ variant: 'secondary' }), 'mt-5 rounded-lg')}
              >
                <X className="size-4" aria-hidden="true" />
                Clear filters
              </button>
            )}
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-sm text-slate-600">
                <Users className="size-4 text-brand-600" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-slate-900">{meta.total}</span> doctor
                  {meta.total === 1 ? '' : 's'}
                  {department && <> in {department.label}</>}
                </span>
              </p>
              {filtered && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
                >
                  <X className="size-4" aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-x-5 gap-y-2 sm:gap-y-4 md:grid-cols-2 xl:grid-cols-3">
              {items.map((d) => (
                <DoctorCard key={d.id} doctor={d} />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="doctors" />
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
