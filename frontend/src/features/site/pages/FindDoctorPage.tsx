import { CalendarCheck, IndianRupee, SearchX, Stethoscope, Users, X } from 'lucide-react';

import { FilterSelect, Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { BranchBar, useBranchPicked, useSelectedBranch } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { WEEKDAYS } from '@/lib/format';
import { addDays, dateToInstant, HOSPITAL_TIME_ZONE, hospitalToday } from '@/lib/hospital-date';

import { DoctorCard } from '../components/DoctorCard';
import { BannerChip, PageBanner } from '../components/PageBanner';

/**
 * The next week of days to search for: "Today", "Tomorrow", then "Mon, 21 Dec"; `phrase` reads
 * in a sentence ("today", "on Mon, 21 Dec").
 */
function dayOptions() {
  const today = hospitalToday();
  return Array.from({ length: 7 }, (_, i) => {
    const value = addDays(today, i);
    if (i < 2) return { value, label: i ? 'Tomorrow' : 'Today', phrase: i ? 'tomorrow' : 'today' };
    const weekday = WEEKDAYS[new Date(`${value}T00:00:00Z`).getUTCDay()]!.slice(0, 3);
    const date = dateToInstant(value).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: HOSPITAL_TIME_ZONE,
    });
    return { value, label: `${weekday}, ${date}`, phrase: `on ${weekday}, ${date}` };
  });
}

const CONSULT_TYPES = [
  { value: 'hospital', label: 'Hospital visit' },
  { value: 'online', label: 'Video consultation' },
];

/**
 * Public: browse the nearest branch's doctors by speciality, the day they consult and whether
 * they take video consultations, then book one.
 */
export function FindDoctorPage() {
  const { page, get, set } = useListParams();
  const days = dayOptions();
  // A day saved in an old link that has since passed is ignored.
  const day = days.find((d) => d.value === get('day'));
  const online = get('type') === 'online';
  const departments = useDepartmentOptions();
  const selection = useSelectedBranch();
  useBranchPicked(() => set({ page: 1 }));
  const query = useDoctors(
    {
      page,
      limit: 12,
      search: orUndefined(get('search')),
      departmentId: orUndefined(get('departmentId')),
      branchId: orUndefined(selection.branchId),
      availableOn: day?.value,
      offersVideo: online ? 'true' : undefined,
    },
    { enabled: selection.ready },
  );
  const department = departments.find((d) => d.value === get('departmentId'));
  const filtered = Boolean(get('search') || get('departmentId') || day || get('type'));
  const clearFilters = () =>
    set({ search: undefined, departmentId: undefined, day: undefined, type: undefined });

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
        <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-3 [&>:first-child]:col-span-2">
          <FilterSelect
            label="All specialities"
            value={get('departmentId')}
            onChange={(departmentId) => set({ departmentId })}
            options={departments}
          />
          <FilterSelect
            label="Any day"
            value={day?.value ?? ''}
            onChange={(value) => set({ day: value })}
            options={days}
          />
          <FilterSelect
            label="Any consultation"
            value={get('type')}
            onChange={(type) => set({ type })}
            options={CONSULT_TYPES}
          />
        </div>
      </div>
      <BranchBar selection={selection} className="px-1" />

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <SearchX className="size-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-semibold text-slate-900">No doctors found at this branch</p>
            <p className="mt-1 text-sm text-slate-500">
              {day || online
                ? `No doctor here ${online ? 'takes video consultations' : 'consults'}${day ? ` ${day.phrase}` : ''}${department ? ` in ${department.label}` : ''}. Try another day, clear the filters or change the branch above.`
                : 'Try another speciality, clear the search or change the branch above.'}
            </p>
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
                  {online && <> for video consultations</>}
                  {day && <> consulting {day.phrase}</>}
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
                <DoctorCard key={d.id} doctor={d} date={day?.value} online={online} />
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
