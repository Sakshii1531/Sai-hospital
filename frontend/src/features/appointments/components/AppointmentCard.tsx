import { CalendarClock, Clock, Gift, Hash, History, MapPin, Stethoscope, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';

import { BookingQrButton } from '@/components/booking-qr/BookingQr';
import { ItemPaymentBadge } from '@/features/payments';
import { ForMemberTag } from '@/features/family';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay, slotLength } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { useLiveVisit } from '../queue';
import { AppointmentStatusBadge } from './AppointmentStatusBadge';
import { LiveQueue } from './LiveQueue';
import { HomeVisitTag } from './VideoTag';

function savingLabel(a: Appointment) {
  if (a.followUpPrice)
    return a.fee === 0 ? 'Free follow-up visit' : `${formatCurrency(a.discount)} follow-up discount`;
  if (a.freeConsultation) return 'Free consultation from your membership';
  return `${formatCurrency(a.discount)} membership saving`;
}

export function AppointmentCard({
  appointment: a,
  actions,
}: {
  appointment: Appointment;
  actions?: ReactNode;
}) {
  const live = useLiveVisit(a);
  const inactive = a.status === 'cancelled' || a.status === 'no_show' || a.status === 'expired';
  // Missed, but the hospital keeps bookings valid for a few days: a new time, or a walk-in.
  const today = hospitalToday();
  const validUntil = live.status === 'missed' ? (a.checkInUntil ?? a.validUntil) : undefined;
  const validDay = (date: string) =>
    date === today ? 'today' : formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-3.5 p-4 sm:p-5">
        <div
          className={cn(
            'flex w-14 shrink-0 flex-col items-center justify-center rounded-lg py-2',
            inactive ? 'bg-slate-100 text-slate-500' : 'bg-brand-50 text-brand-800',
          )}
        >
          <span className="text-[11px] font-semibold tracking-wide uppercase">
            {formatDate(a.date, { month: 'short' })}
          </span>
          <span className="text-xl leading-tight font-semibold">
            {formatDate(a.date, { day: 'numeric' })}
          </span>
          <span className="text-[11px]">{formatDate(a.date, { weekday: 'short' })}</span>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900">{a.doctor.name}</p>
              <p className="flex items-center gap-1 truncate text-sm text-slate-500">
                <Stethoscope className="size-3.5 shrink-0" aria-hidden="true" />
                {a.department.name}
              </p>
            </div>
            <AppointmentStatusBadge appointment={live} forPatient />
          </div>

          {a.mode === 'home_visit' && <HomeVisitTag />}
          {a.forMember && <ForMemberTag member={a.forMember} />}

          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Time</dt>
              <Clock className="size-4 text-slate-400" aria-hidden="true" />
              <dd>
                {formatTimeOfDay(a.time)} · {slotLength(a)}
              </dd>
            </div>
            {a.mode !== 'home_visit' && (
              <div className="flex items-center gap-1.5">
                <dt className="sr-only">Token</dt>
                <Hash className="size-4 text-slate-400" aria-hidden="true" />
                <dd>Token {a.token}</dd>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Booking ID</dt>
              <Ticket className="size-4 text-slate-400" aria-hidden="true" />
              <dd className="tabular">{a.bookingNo}</dd>
            </div>
            <div className="flex min-w-0 items-center gap-1.5">
              <dt className="sr-only">Branch</dt>
              <MapPin className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
              {/* A home visit: the branch whose doctor came. */}
              <dd className="truncate">{a.mode === 'home_visit' ? `By ${a.branch.name}` : a.branch.name}</dd>
            </div>
          </dl>

          {live.status === 'missed' && (
            <p className="flex items-start gap-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              <CalendarClock className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>
                You missed this appointment, so its time was given to others.
                {validUntil ? (
                  <>
                    {' '}
                    Your booking is valid till{' '}
                    <strong className="font-semibold">{validDay(validUntil)}</strong>: pick a new time at no
                    extra charge, or walk in and check in at the reception to join that day&apos;s queue.
                  </>
                ) : (
                  ' Your booking details are being updated.'
                )}
              </span>
            </p>
          )}
          {a.status === 'expired' && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <History className="size-3.5" aria-hidden="true" />
              Missed, and not used{a.validUntil ? ` by ${validDay(a.validUntil)}` : ''}: this booking has
              expired.
            </p>
          )}

          {a.missedSlotAt && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <History className="size-3.5" aria-hidden="true" />
              Checked in late · originally booked for{' '}
              {formatDate(a.missedSlotAt, { weekday: 'short', day: 'numeric', month: 'short' })}
            </p>
          )}

          {a.originalStartsAt && !inactive && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <History className="size-3.5" aria-hidden="true" />
              Rescheduled from{' '}
              {formatDate(a.originalStartsAt, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: 'numeric',
                minute: '2-digit',
              }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase())}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-slate-900">
              {a.fee === 0 ? 'No charge' : formatCurrency(a.fee)}
            </span>
            {a.discount > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-brand-700">
                <Gift className="size-3.5" aria-hidden="true" />
                {savingLabel(a)}
              </span>
            )}
            {!inactive && a.fee > 0 && <ItemPaymentBadge status={a.paymentStatus} />}
            {/* One booked with lab tests is checked in with that booking's own code. */}
            {(a.status === 'booked' || a.status === 'missed') &&
              (a.mode ?? 'in_person') === 'in_person' &&
              !a.combinedBookingId && <BookingQrButton bookingNo={a.bookingNo} className="ml-auto" />}
          </div>
        </div>
      </div>
      <LiveQueue appointment={a} className="mx-4 mb-4 sm:mx-5 sm:mb-5" />
      {/* The visit moved on since the list was loaded (checked in, with the doctor...): its actions
          were for before, and come back as they are now once the list is loaded again. */}
      {actions && live.status === a.status && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">{actions}</div>
      )}
    </article>
  );
}
