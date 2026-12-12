import { Award, Check, Clock, MapPin, Stethoscope, X } from 'lucide-react';
import { useState } from 'react';

import { Pagination, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Avatar, Button } from '@/components/ui';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

/**
 * All doctors who take bookings, narrowed by any number of specialities (none ticked = all).
 */
export function DoctorPicker({ value, onChange }: { value?: Doctor; onChange: (doctor: Doctor) => void }) {
  const specialities = useDepartmentOptions();
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const doctors = useDoctors({
    page,
    limit: 10,
    isActive: 'true',
    departmentIds: picked.length ? picked.join(',') : undefined,
    search: search || undefined,
  });
  const toggle = (id: string) => {
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    setPage(1);
  };

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-medium text-slate-700">
          <span>
            Speciality <span className="font-normal text-slate-500">(choose one or more)</span>
          </span>
          {picked.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPicked([]);
                setPage(1);
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
            >
              <X className="size-3.5" aria-hidden="true" />
              Clear ({picked.length})
            </button>
          )}
        </legend>
        <div className="flex flex-wrap gap-2">
          {specialities.map((s) => {
            const on = picked.includes(s.value);
            return (
              <button
                key={s.value}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(s.value)}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors',
                  on
                    ? 'border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
                )}
              >
                {on ? (
                  <Check className="size-4 text-brand-600" aria-hidden="true" />
                ) : (
                  <Stethoscope className="size-4 text-slate-400" aria-hidden="true" />
                )}
                {s.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <SearchInput
        value={search}
        onChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        placeholder="Search doctors"
      />

      <QueryState
        query={doctors}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No doctors found"
            description={
              picked.length || search ? 'Try other specialities or clear the search.' : 'No doctors take bookings right now.'
            }
            action={
              picked.length || search ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPicked([]);
                    setSearch('');
                    setPage(1);
                  }}
                >
                  Show all doctors
                </Button>
              ) : undefined
            }
          />
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {items.map((d) => {
                const selected = d.id === value?.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChange(d)}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border bg-white p-3.5 text-left transition-colors',
                      selected
                        ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600'
                        : 'border-slate-200 hover:border-brand-300',
                    )}
                  >
                    <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{d.name}</span>
                      <span className="block truncate text-sm text-slate-600">
                        {d.department.name}
                        {d.specialization && ` · ${d.specialization}`}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Award className="size-3.5" aria-hidden="true" />
                          {d.experienceYears} yrs
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden="true" />
                          {d.slotMinutes} min
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5" aria-hidden="true" />
                          {d.branch.name}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold text-slate-900">{formatCurrency(d.consultationFee)}</span>
                      <span className="text-[11px] text-slate-500">per visit</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {meta.totalPages > 1 && <Pagination meta={meta} onPageChange={setPage} noun="doctors" />}
          </div>
        )}
      </QueryState>
    </div>
  );
}
