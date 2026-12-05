import { SearchX, Stethoscope } from 'lucide-react';

import { FilterSelect, Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';

import { DoctorCard } from '../components/DoctorCard';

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

  return (
    <div className="space-y-6">
      <div>
        <p className="hidden items-center gap-2 text-sm font-semibold text-brand-600 lg:flex">
          <Stethoscope className="size-4" aria-hidden="true" />
          Find a doctor
        </p>
        <h1 className="sr-only mt-1 text-2xl lg:not-sr-only font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {department ? `${department.label} specialists` : 'Our doctors'}
        </h1>
        <p className="text-sm text-slate-600 lg:mt-1.5 lg:text-base">
          See qualifications, consulting days and fees, then book a visit.
        </p>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Doctor name or speciality"
        />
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

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <SearchX className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">No doctors match these filters</p>
            <p className="text-sm text-slate-500">Try another speciality or clear the search.</p>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-5">
            <p className="text-sm text-slate-500">
              {meta.total} doctor{meta.total === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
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
