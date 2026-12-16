import { Award, Clock, GraduationCap, MapPin, Stethoscope, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

import { SpecialitySelect } from './SpecialitySelect';

/** One step of a booking page: a titled card. */
export function BookingStep({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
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

/** The speciality step, the same for a hospital visit and an online consultation. */
export function SpecialityStep({ value, onToggle }: { value: string[]; onToggle: (id: string) => void }) {
  return (
    <BookingStep icon={Stethoscope} title="Speciality">
      <SpecialitySelect value={value} onToggle={onToggle} />
    </BookingStep>
  );
}

/** The doctors to choose from, as cards. */
export function DoctorOptions({
  doctors,
  value,
  onChange,
  feeNote,
  showBranch = false,
}: {
  doctors: Doctor[];
  value: string;
  onChange: (doctorId: string) => void;
  /** Under the fee, e.g. "per visit". */
  feeNote: string;
  /** Doctors of several branches in one list (home visits): each says which branch it is from. */
  showBranch?: boolean;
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
                {showBranch && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {d.branch.name}
                  </span>
                )}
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
