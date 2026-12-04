import { Award, CalendarDays, GraduationCap, MapPin } from 'lucide-react';
import { Link } from 'react-router';

import { Avatar, buttonStyles } from '@/components/ui';
import { workingDays } from '@/features/doctors';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

/** Booking link that opens the booking page with this doctor already chosen. */
const bookDoctorPath = (d: Doctor) =>
  `/book?${new URLSearchParams({ branchId: d.branch.id, departmentId: d.department.id, doctorId: d.id })}`;

/** A doctor as shown on the public website. */
export function DoctorCard({ doctor: d }: { doctor: Doctor }) {
  return (
    <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start gap-4">
        <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="xl" className="ring-4 ring-brand-50" />
        <div className="min-w-0 flex-1 pt-1">
          <h3 className="font-semibold leading-snug text-slate-900">{d.name}</h3>
          <p className="mt-0.5 text-sm font-medium text-brand-700">{d.department.name}</p>
          {d.specialization && (
            <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{d.specialization}</p>
          )}
        </div>
      </div>
      <ul className="mt-4 mb-4 space-y-1.5 text-sm text-slate-600">
        <li className="flex items-center gap-2">
          <GraduationCap className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">{d.qualification}</span>
        </li>
        <li className="flex items-center gap-2">
          <Award className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          {d.experienceYears} years of experience
        </li>
        <li className="flex items-center gap-2">
          <CalendarDays className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          {workingDays(d.schedule)}
        </li>
        <li className="flex items-center gap-2">
          <MapPin className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">{d.branch.name}</span>
        </li>
      </ul>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p>
          <span className="block text-xs text-slate-500">Consultation fee</span>
          <span className="text-lg font-semibold text-slate-900">{formatCurrency(d.consultationFee)}</span>
        </p>
        <Link to={bookDoctorPath(d)} className={cn(buttonStyles())}>
          Book visit
        </Link>
      </div>
    </article>
  );
}
