import { Award, Check, Clock, GraduationCap, Stethoscope, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Avatar } from '@/components/ui';
import { useDepartmentOptions } from '@/features/departments';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

/** One step of a booking page: a titled card. */
export function BookingStep({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        <Icon className="size-[18px] text-brand-600" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Square selectable tiles (not pills). A string value picks one; an array value lets the patient
 * tick several (onChange then gets the tile clicked, to toggle it).
 */
function OptionTiles({
  options,
  value,
  onChange,
  icon: Icon,
}: {
  options: Array<{ value: string; label: string }>;
  value: string | string[];
  onChange: (value: string) => void;
  icon: LucideIcon;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {options.map((o) => {
        const selected = Array.isArray(value) ? value.includes(o.value) : o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors',
              selected
                ? 'border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600'
                : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
            )}
          >
            <Icon
              className={cn('size-4 shrink-0', selected ? 'text-brand-600' : 'text-slate-400')}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 leading-snug">{o.label}</span>
            {selected && <Check className="size-4 shrink-0 text-brand-600" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/** The speciality step, the same for a hospital visit and an online consultation: tick one or more. */
export function SpecialityStep({ value, onToggle }: { value: string[]; onToggle: (id: string) => void }) {
  const specialities = useDepartmentOptions();
  return (
    <BookingStep icon={Stethoscope} title="Speciality">
      {specialities.length > 1 && (
        <p className="-mt-1 text-sm text-slate-500">
          Choose one or more{value.length > 1 && ` · ${value.length} selected`}
        </p>
      )}
      {specialities.length ? (
        <OptionTiles icon={Stethoscope} options={specialities} value={value} onChange={onToggle} />
      ) : (
        <p className="text-sm text-slate-500">No specialities are open for booking yet.</p>
      )}
    </BookingStep>
  );
}

/** The doctors to choose from, as cards. */
export function DoctorOptions({
  doctors,
  value,
  onChange,
  feeNote,
}: {
  doctors: Doctor[];
  value: string;
  onChange: (doctorId: string) => void;
  /** Under the fee, e.g. "per visit". */
  feeNote: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {doctors.map((d) => {
        const selected = d.id === value;
        return (
          <button
            key={d.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(d.id)}
            className={cn(
              'flex items-start gap-3 rounded-xl border bg-white p-3.5 text-left transition-colors',
              selected
                ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600'
                : 'border-slate-200 hover:border-brand-300',
            )}
          >
            <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{d.name}</p>
              <p className="truncate text-sm text-slate-600">
                {d.department.name}
                {d.specialization && ` · ${d.specialization}`}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="size-3.5" aria-hidden="true" />
                  {d.qualification}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Award className="size-3.5" aria-hidden="true" />
                  {d.experienceYears} yrs experience
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {d.slotMinutes} min consultation
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-semibold text-slate-900">{formatCurrency(d.consultationFee)}</p>
              <p className="text-[11px] text-slate-500">{feeNote}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
