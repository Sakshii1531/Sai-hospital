import { Award, CalendarDays, CalendarPlus, MapPin, Phone, Video } from 'lucide-react';
import { Link } from 'react-router';

import { Avatar } from '@/components/ui';
import { workingDays } from '@/features/doctors';
import { useContacts } from '@/features/settings';
import { formatCurrency } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Doctor } from '@/types/api';

/**
 * Booking link that opens the booking page with this doctor already chosen, and the day and
 * consultation type picked in the search filters, if any.
 */
const bookDoctorPath = (d: Doctor, opts: { date?: string; online?: boolean }) => {
  const params = new URLSearchParams({
    branchId: d.branch.id,
    departmentId: d.department.id,
    doctorId: d.id,
  });
  if (opts.online && d.offersVideo) params.set('type', 'online');
  if (opts.date) params.set('date', opts.date);
  return `/book-appointment?${params}`;
};

const circleButton =
  'flex size-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

/**
 * A doctor as shown on the public website: a profile card with the round photo overlapping its
 * top-left corner, the name and tags beside it, a short description, and a wide "Book visit"
 * button next to round call and directions buttons.
 */
export function DoctorCard({
  doctor: d,
  date,
  online = false,
}: {
  doctor: Doctor;
  /** The day searched for, "YYYY-MM-DD": the booking page opens on it. */
  date?: string;
  /** Searched for video consultations: the booking page opens on the online side. */
  online?: boolean;
}) {
  const { supportPhone } = useContacts();
  return (
    <article className="pt-8 sm:pt-10">
      <div className="flex h-full flex-col rounded-2xl bg-white px-4 pb-4 shadow-[0_12px_30px_-16px_rgba(15,23,42,0.25)] sm:rounded-[2rem] sm:px-5 sm:pb-5 sm:shadow-[0_20px_45px_-20px_rgba(15,23,42,0.28)] ring-1 ring-slate-200/70">
        <div className="-mt-8 flex items-end gap-3 sm:-mt-10 sm:gap-4">
          <Avatar
            name={d.name}
            src={mediaUrl(d.photoUrl)}
            className="size-18 shrink-0 bg-brand-50 text-xl shadow-lg ring-4 sm:size-24 sm:text-2xl shadow-slate-900/10 ring-white"
          />
          <div className="min-w-0 pb-1">
            <h3 className="truncate text-base leading-tight font-semibold sm:text-xl tracking-tight text-slate-900">
              {d.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
                {d.department.name}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                <Award className="size-3" aria-hidden="true" />
                {d.experienceYears} yrs exp
              </span>
              {d.offersVideo && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-800">
                  <Video className="size-3" aria-hidden="true" />
                  Video
                </span>
              )}
            </div>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-500 sm:mt-4 sm:text-sm">
          {[d.qualification, d.specialization].filter(Boolean).join(' · ')}
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          <li className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5 text-slate-400" aria-hidden="true" />
            {workingDays(d.schedule)}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5 text-slate-400" aria-hidden="true" />
            {d.branch.name}
          </li>
          <li className="font-semibold text-slate-800">{formatCurrency(d.consultationFee)} fee</li>
        </ul>

        <div className="mt-auto flex items-center gap-2 pt-4 sm:pt-5">
          <Link
            to={bookDoctorPath(d, { date, online })}
            aria-label={`${online && d.offersVideo ? 'Book a video consultation' : 'Book a visit'} with ${d.name}`}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-brand-700 text-sm font-semibold text-white shadow-md shadow-brand-900/20 transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <CalendarPlus className="size-4" aria-hidden="true" />
            {online && d.offersVideo ? 'Book video call' : 'Book visit'}
          </Link>
          <a
            href={`tel:${supportPhone}`}
            aria-label="Call the hospital"
            title="Call the hospital"
            className={circleButton}
          >
            <Phone className="size-[18px]" aria-hidden="true" />
          </a>
          <Link
            to="/contact"
            aria-label={`Find ${d.branch.name}`}
            title="Find the branch"
            className={circleButton}
          >
            <MapPin className="size-[18px]" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
