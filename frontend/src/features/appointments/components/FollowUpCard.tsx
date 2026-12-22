import { CalendarPlus } from 'lucide-react';
import { Link } from 'react-router';

import { buttonStyles } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { followUpOffer, useAppointmentQuote } from '../booking-price';
import { followUpPath } from '../follow-up';

/** The follow-up the doctor advised: when, what it costs if less than usual, and booking it. */
export function FollowUpCard({ appointment: a }: { appointment: Appointment }) {
  const date = a.followUpDate;
  const today = hospitalToday();
  const offer = followUpOffer(
    useAppointmentQuote(
      date
        ? {
            doctorId: a.doctor.id,
            date: date > today ? date : today,
            ...(a.forMember && { familyMemberId: a.forMember.id }),
          }
        : undefined,
    ).data,
  );
  if (!date) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:p-5">
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">Follow-up advised</p>
        <p className="text-sm text-slate-700">
          {a.doctor.name} {date < today ? 'asked' : 'asks'} to see {a.forMember ? a.forMember.name : 'you'}{' '}
          again on{' '}
          <span className="font-medium">
            {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
          .
        </p>
        {offer && (
          <p className="mt-1 text-sm font-medium text-brand-800">
            This follow-up is {offer.what} on any date up to {offer.until}.
          </p>
        )}
      </div>
      <Link to={followUpPath(a)} className={buttonStyles()}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        Book follow-up
      </Link>
    </section>
  );
}
