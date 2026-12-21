import { CalendarCheck2, CalendarClock, CalendarPlus, CalendarX2, FileText } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader, SegmentedTabs } from '@/components/ui';
import { BookingCard, bookingPath, useMyBookings } from '@/features/combined-booking';
import { PushPrompt } from '@/features/inbox';
import { AwaitingPayment, ItemInvoiceButton, PayOnlineButton } from '@/features/payments';
import { PrescriptionList } from '@/features/teleconsult';
import { useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, CombinedBooking } from '@/types/api';
import { ReviewAction } from '@/features/reviews';

import { useCancelAppointment, useMyAppointments } from '../api';
import { followUpPath, rebookPath } from '../follow-up';
import { AppointmentCard } from '../components/AppointmentCard';
import { PrescriptionModal } from '../components/PrescriptionModal';
import { RescheduleModal } from '../components/RescheduleModal';

const TABS = [
  { value: 'upcoming', label: 'Upcoming', icon: CalendarPlus },
  { value: 'completed', label: 'Completed', icon: CalendarCheck2 },
  { value: 'cancelled', label: 'Cancelled & missed', icon: CalendarX2 },
  { value: 'prescriptions', label: 'Prescriptions', icon: FileText },
] as const;
type Tab = (typeof TABS)[number]['value'];
type Scope = Exclude<Tab, 'prescriptions'>;

/** "today", or "Wed, 16 Dec". */
const validTill = (date: string) =>
  date === hospitalToday() ? 'today' : formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** Older links use "past", for what is now split in two. */
const tabOf = (value: string): Tab =>
  value === 'past' ? 'completed' : (TABS.find((t) => t.value === value)?.value ?? 'upcoming');

const EMPTY: Record<Scope, { title: string; text: string }> = {
  upcoming: { title: 'No upcoming appointments', text: 'Book a visit and it shows up here.' },
  completed: {
    title: 'No completed visits yet',
    text: 'After a visit you find its prescription, invoice and follow-up here.',
  },
  cancelled: { title: 'Nothing here', text: 'Visits that were cancelled or missed are listed here.' },
};

export function MyAppointmentsPage() {
  const { get, set } = useListParams();
  const tab = tabOf(get('scope'));
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="My appointments"
        description="Your visits, tokens, payments and prescriptions."
        actions={
          <Link to="/book-appointment" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book new
          </Link>
        }
      />
      <SegmentedTabs
        label="Appointments"
        tabs={TABS}
        value={tab}
        onChange={(value) => set({ scope: value === 'upcoming' ? undefined : value })}
      />
      {tab === 'prescriptions' ? <PrescriptionList /> : <AppointmentList scope={tab} />}
    </div>
  );
}

function AppointmentList({ scope }: { scope: Scope }) {
  const { page, set } = useListParams();
  const upcoming = scope === 'upcoming';
  // Bookings with lab tests have a card of their own, which stays until both parts are finished.
  const query = useMyAppointments({ page, limit: 10, scope, ...(upcoming && { standalone: 'true' }) });
  const combined = useMyBookings({ scope: 'open', page: 1, limit: 50 }, { enabled: upcoming });
  const bookings = upcoming && page === 1 ? (combined.data?.items ?? []) : [];
  const cancel = useCancelAppointment();
  const justBooked = (useLocation().state as { booked?: boolean } | null)?.booked;
  const [moving, setMoving] = useState<Appointment | null>(null);
  const [moved, setMoved] = useState<Appointment | null>(null);
  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);

  const onCancel = (id: string) => {
    if (window.confirm('Cancel this appointment? The slot will be released for other patients.'))
      cancel.mutate({ id });
  };

  return (
    <div className="space-y-4">
      {justBooked && scope === 'upcoming' && page === 1 && (
        <Alert tone="success">Your appointment is booked. Please arrive 10 minutes early.</Alert>
      )}
      {cancel.isError && <Alert tone="error">{getErrorMessage(cancel.error)}</Alert>}
      {moved && (
        <Alert tone="success">
          Rescheduled to {formatDate(moved.date, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
          {formatTimeOfDay(moved.time)} · Token {moved.token}.
        </Alert>
      )}

      {scope === 'upcoming' && Boolean(query.data?.items.length) && (
        <PushPrompt text="Get told on this device when your visit is complete and your prescription is ready." />
      )}

      {upcoming && combined.isError && <Alert tone="error">{getErrorMessage(combined.error)}</Alert>}

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0 && bookings.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <CalendarX2 className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="font-medium text-slate-800">{EMPTY[scope].title}</p>
              <p className="mt-0.5 text-sm text-slate-500">{EMPTY[scope].text}</p>
            </div>
            {scope === 'upcoming' && (
              <Link to="/book-appointment" className={buttonStyles()}>
                <CalendarPlus className="size-4" aria-hidden="true" />
                Book an appointment
              </Link>
            )}
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            {upcoming && page === 1 && (
              <NextVisit visits={[...items, ...bookings.map((b) => b.appointment)]} />
            )}
            <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
              {/* Upcoming: visits and visits with lab tests together, the latest booked first. */}
              {[...bookings, ...items]
                .sort((x, y) => (upcoming ? y.createdAt.localeCompare(x.createdAt) : 0))
                .map((a) =>
                  isBooking(a) ? (
                    <BookingCard key={a.id} booking={a} />
                  ) : (
                    <AppointmentCard
                      key={a.id}
                      appointment={a}
                      actions={
                        (a.combinedBookingId && a.status !== 'completed' && (
                          <div className="flex justify-end">
                            <Link
                              to={bookingPath(a.combinedBookingId)}
                              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                            >
                              View booking with lab tests
                            </Link>
                          </div>
                        )) ||
                        (a.status === 'completed' && (
                          <CompletedVisitActions
                            appointment={a}
                            onViewPrescription={() => setPrescriptionId(a.id)}
                          />
                        )) ||
                        (scope === 'upcoming' && a.status === 'pending_payment' && (
                          <div className="flex flex-wrap items-end justify-between gap-2">
                            <AwaitingPayment
                              purpose="appointment"
                              referenceId={a.id}
                              amount={a.fee}
                              holdUntil={a.holdExpiresAt}
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-700 hover:bg-red-50"
                              isLoading={cancel.isPending && cancel.variables.id === a.id}
                              onClick={() => onCancel(a.id)}
                            >
                              Cancel
                            </Button>
                          </div>
                        )) ||
                        (scope === 'upcoming' && a.status === 'missed' && a.canReschedule && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {a.paymentStatus === 'unpaid' ? (
                              <PayOnlineButton
                                size="sm"
                                purpose="appointment"
                                referenceId={a.id}
                                amount={a.fee}
                                offlineHint="Or pay at the reception when you come."
                              />
                            ) : (
                              <span className="text-xs text-slate-500">No extra charge for a new time.</span>
                            )}
                            <Button size="sm" onClick={() => setMoving(a)}>
                              <CalendarClock className="size-3.5" aria-hidden="true" />
                              Reschedule (valid till {validTill(a.validUntil ?? a.checkInUntil ?? a.date)})
                            </Button>
                          </div>
                        )) ||
                        (scope === 'cancelled' && (
                          <div className="flex justify-end">
                            <Link
                              to={rebookPath(a)}
                              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                            >
                              <CalendarPlus className="size-3.5" aria-hidden="true" />
                              Book again
                            </Link>
                          </div>
                        )) ||
                        (scope === 'upcoming' &&
                          a.status === 'booked' &&
                          (a.paymentStatus !== 'paid' || a.canReschedule) && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {a.paymentStatus === 'unpaid' ? (
                                <PayOnlineButton
                                  size="sm"
                                  purpose="appointment"
                                  referenceId={a.id}
                                  amount={a.fee}
                                  offlineHint="Pay at the reception when you arrive."
                                />
                              ) : (
                                <span />
                              )}
                              <div className="flex flex-wrap gap-1">
                                {a.canReschedule && (
                                  <Button size="sm" variant="secondary" onClick={() => setMoving(a)}>
                                    <CalendarClock className="size-3.5" aria-hidden="true" />
                                    Reschedule
                                  </Button>
                                )}
                                {a.paymentStatus !== 'paid' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-red-700 hover:bg-red-50"
                                    isLoading={cancel.isPending && cancel.variables.id === a.id}
                                    onClick={() => onCancel(a.id)}
                                  >
                                    Cancel
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))
                      }
                    />
                  ),
                )}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="appointments" />
            )}
          </div>
        )}
      </QueryState>
      <RescheduleModal
        appointment={moving}
        onClose={() => setMoving(null)}
        onDone={(updated) => setMoved(updated)}
      />
      <PrescriptionModal appointmentId={prescriptionId} onClose={() => setPrescriptionId(null)} />
    </div>
  );
}

const isBooking = (x: Appointment | CombinedBooking): x is CombinedBooking => 'doctorAt' in x;

/** The soonest visit still to come, when the list is in the order they were booked. */
function NextVisit({ visits }: { visits: Appointment[] }) {
  const now = new Date().toISOString();
  const next = visits
    .filter((a) => (a.status === 'booked' || a.status === 'checked_in') && a.endsAt > now)
    .sort((x, y) => x.startsAt.localeCompare(y.startsAt))[0];
  if (!next) return null;
  const today = next.date === hospitalToday();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-3.5 text-white shadow-sm sm:px-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
        <CalendarClock className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium tracking-wide text-white/75 uppercase">Your next visit</p>
        <p className="font-semibold">
          {today ? 'Today' : formatDate(next.date, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
          {formatTimeOfDay(next.time)} · {next.doctor.name}
        </p>
      </div>
      <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-medium">Token {next.token}</span>
    </div>
  );
}

/** A finished visit: its page (prescription, bill), the follow-up if one is advised, and its review. */
function CompletedVisitActions({
  appointment: a,
  onViewPrescription,
}: {
  appointment: Appointment;
  onViewPrescription: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          {a.followUpDate
            ? `Follow-up advised on ${formatDate(a.followUpDate, { weekday: 'short', day: 'numeric', month: 'short' })}`
            : a.hasPrescription
              ? 'Your prescription is ready.'
              : ''}
        </p>
        {/* On a phone: the prescription on its own row, the rest side by side below it. */}
        <div className="flex items-start gap-1.5 max-sm:w-full max-sm:flex-wrap">
          {a.fee > 0 && a.paymentStatus === 'paid' && (
            <ItemInvoiceButton
              purpose="appointment"
              referenceId={a.id}
              wrapperClassName="max-sm:flex-1"
              variant="ghost"
              className="max-sm:w-full"
            />
          )}
          {a.followUpDate && (
            <Link
              to={followUpPath(a)}
              className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'max-sm:flex-1')}
            >
              <CalendarPlus className="size-3.5" aria-hidden="true" />
              Book follow-up
            </Link>
          )}
          {a.hasPrescription ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={onViewPrescription}
              className="max-sm:order-first max-sm:w-full"
            >
              <FileText className="size-3.5" aria-hidden="true" />
              View prescription
            </Button>
          ) : (
            <Link
              to={`/my-appointments/${a.id}`}
              className={cn(
                buttonStyles({ variant: 'secondary', size: 'sm' }),
                'max-sm:order-first max-sm:w-full',
              )}
            >
              View visit
            </Link>
          )}
        </div>
      </div>
      <ReviewAction
        kind="appointment"
        bookingId={a.id}
        about={a.doctor.name}
        completedAt={a.completedAt}
        earlier={a.feedback}
      />
    </div>
  );
}
