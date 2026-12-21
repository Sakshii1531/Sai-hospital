import { useMutation } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Clock3,
  Download,
  FileText,
  FlaskConical,
  Hourglass,
  Lock,
  MapPin,
  Receipt,
  RefreshCw,
  Stethoscope,
  Ticket,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { BookingQrButton } from '@/components/booking-qr/BookingQr';
import { QueryState } from '@/components/feedback';
import { Alert, Badge, Button, buttonStyles, PageHeader } from '@/components/ui';
import {
  AppointmentCard,
  AppointmentStatusBadge,
  appointmentsApi,
  PrescriptionModal,
  RescheduleModal,
  useCancelAppointment,
} from '@/features/appointments';
import { formatTurnaround } from '@/features/diagnostics';
import { ForMemberTag } from '@/features/family';
import { BookingStatusBadge } from '@/features/home-collection';
import { HomeVisitStatusBadge } from '@/features/home-visits';
import {
  LAB_ORDER_STATUS,
  OrderProgress,
  useCancelLabOrder,
  useCancelLabTest,
  useDownloadReport,
} from '@/features/lab-orders';
import { ItemPaymentBadge, ReceiptButton, REFUND_STATUS } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { bookAgainState } from '@/lib/booking-draft';
import { cn } from '@/lib/cn';
import { clockTime, formatCurrency, formatDate, formatMoment, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { CombinedBooking, LabOrder } from '@/types/api';

import { useBooking } from '../api';
import { CancelDialog, type Cancelling } from '../components/CancelDialog';
import { bookingPath } from '../paths';
import { billItems, BOOKING_STATUS, countTests, DOCTOR_PART, heldUntil, TESTS_PART } from '../status';
import { useContinueToBill } from '../use-continue-to-bill';

/** Why the server let an unpaid app booking go (appointment.model HOLD_EXPIRED_REASON). */
const HOLD_EXPIRED_REASON = 'Payment not completed in time';

const day = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * A doctor and lab tests booked together: the doctor at the hospital, by video or at home, the
 * tests at the lab or at home. Each part has its own live status and actions, so one can be moved,
 * cancelled or finished without touching the other. A visit and tests at the hospital are handled
 * here; video calls, home visits and home collections on their own pages, linked from here.
 */
export function BookingPage() {
  const { id = '' } = useParams();
  const query = useBooking(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Your booking" description="Doctor and lab tests, each with its live status." />
      <QueryState query={query}>{(booking) => <Booking booking={booking} />}</QueryState>
    </div>
  );
}

function Booking({ booking: b }: { booking: CombinedBooking }) {
  const { appointment: a, labOrder: o } = b;
  const [moving, setMoving] = useState(false);
  const [prescriptionOpen, setPrescriptionOpen] = useState(false);
  const [cancelling, setCancelling] = useState<Cancelling | null>(null);
  const [news, setNews] = useState<string>();
  const status = BOOKING_STATUS[b.status];
  const open = b.status !== 'completed' && b.status !== 'cancelled';

  return (
    <>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-brand-50 via-brand-50/40 to-white p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <Ticket className="size-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Booking ID</p>
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="tabular text-lg font-semibold tracking-tight text-slate-900">
                  {b.bookingNo}
                </span>
                <Badge tone={status.tone} icon={status.icon}>
                  {status.label}
                </Badge>
              </p>
            </div>
          </div>
          {/* The reception's QR is for confirmed bookings only. */}
          {open && !heldUntil(b) && <BookingQrButton bookingNo={b.bookingNo} />}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 sm:px-5">
          <span className="inline-flex items-center gap-1.5">
            <Stethoscope className="size-4 text-slate-400" aria-hidden="true" />
            {DOCTOR_PART[b.doctorAt]} + {TESTS_PART[b.testsAt].toLowerCase()}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4 text-slate-400" aria-hidden="true" />
            {b.branch.name}
          </span>
          {b.forMember && <ForMemberTag member={b.forMember} />}
        </div>
      </section>

      {news && <Alert tone="success">{news}</Alert>}
      <NextStep booking={b} />

      <Section icon={Stethoscope} title={DOCTOR_PART[b.doctorAt]}>
        {b.doctorAt === 'hospital' ? (
          <>
            <AppointmentCard
              appointment={a}
              actions={
                (a.status === 'completed' || a.canReschedule || b.cancel.appointment.allowed) && (
                  <VisitActions
                    booking={b}
                    onMove={() => setMoving(true)}
                    onViewPrescription={() => setPrescriptionOpen(true)}
                    onCancel={setCancelling}
                  />
                )
              }
            />
            <VisitReleased booking={b} />
          </>
        ) : (
          <DoctorElsewhere booking={b} />
        )}
      </Section>

      <Section
        icon={FlaskConical}
        title={TESTS_PART[b.testsAt]}
        aside={o && o.status !== 'cancelled' && o.total > 0 && <ItemPaymentBadge status={o.paymentStatus} />}
      >
        {o ? <LabCard booking={b} order={o} onCancel={setCancelling} /> : <CollectionCard booking={b} />}
      </Section>

      <Money booking={b} />

      {open && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          This page updates by itself.
        </p>
      )}

      <RescheduleModal
        appointment={moving ? a : null}
        onClose={() => setMoving(false)}
        onDone={(moved) =>
          setNews(
            `Your doctor visit is now on ${day(moved.date)}, ${formatTimeOfDay(moved.time)} (token ${moved.token}).` +
              (o?.status === 'ordered' ? ` Your lab tests stay on ${day(o.date)}.` : ''),
          )
        }
      />
      <PrescriptionModal
        appointmentId={prescriptionOpen ? a.id : null}
        onClose={() => setPrescriptionOpen(false)}
      />
      <CancelDialog
        item={cancelling}
        onClose={() => setCancelling(null)}
        onDone={(item) => {
          setCancelling(null);
          setNews(
            `${item.what} was cancelled.${item.refund > 0 ? ` ${formatCurrency(item.refund)} is being refunded.` : ''}`,
          );
        }}
      />
    </>
  );
}

/** One line on what to do next, when there is something to know. */
function NextStep({ booking: b }: { booking: CombinedBooking }) {
  const { appointment: a, labOrder: o } = b;
  const today = hospitalToday();
  const holdUntil = heldUntil(b);
  if (holdUntil)
    return (
      <Note icon={Clock3}>
        Not confirmed yet. Pay {formatCurrency(b.money.due)} by {clockTime(holdUntil)} to confirm this
        booking, or it is released.
      </Note>
    );
  // Tests collected at home: their own page has what to do before the technician comes.
  if (!o) return null;
  const fasting = Math.max(0, ...o.items.filter((i) => !i.cancelledAt).map((i) => i.fastingHours ?? 0));
  const samplePending = o.status === 'ordered';
  const visitPending = a.status === 'booked' || a.status === 'checked_in';

  if (samplePending && o.ticketDate === today)
    return (
      <Note icon={FlaskConical}>
        You are checked in at the lab{o.ticketNo ? ` with ticket ${o.ticketNo}` : ''}. Please go to the sample
        counter.{visitPending && ' Your place in the doctor’s queue is kept.'}
      </Note>
    );
  if (samplePending && a.status === 'completed')
    return (
      <Note icon={FlaskConical}>
        Your doctor visit is done. Your lab sample is still to be given: check in at the reception
        {o.date > today ? ` on ${day(o.date)}` : ''}.
      </Note>
    );
  if (samplePending && fasting > 0)
    return (
      <Note icon={Hourglass}>
        Don&apos;t eat for {fasting} hours before giving your sample (water is fine).
        {visitPending && o.date === a.date && ' You can give it first and see the doctor afterwards.'}
      </Note>
    );
  return null;
}

function Note({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Section({
  icon: Icon,
  title,
  aside,
  children,
}: {
  icon: LucideIcon;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-2.5 pt-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="flex items-center gap-2.5 font-semibold text-slate-900">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The visit's time was let go because it wasn't paid in time: say so, and offer the same doctor again. */
function VisitReleased({ booking: b }: { booking: CombinedBooking }) {
  const a = b.appointment;
  if (a.status !== 'cancelled' || a.cancelReason !== HOLD_EXPIRED_REASON) return null;
  const again = `/book-appointment?${new URLSearchParams({
    branchId: a.branch.id,
    departmentId: a.department.id,
    doctorId: a.doctor.id,
  })}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <p className="flex min-w-0 flex-1 items-start gap-2 text-sm text-amber-900">
        <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          This visit was released because it wasn&apos;t paid in time. No money was taken for it.
          {testsKept(b) && ` ${testsKept(b)}`}
        </span>
      </p>
      {/* The form starts from this booking's details: only the time is new. */}
      <Link to={again} state={bookAgainState(a)} className={buttonStyles({ size: 'sm' })}>
        <CalendarPlus className="size-4" aria-hidden="true" />
        Book {a.doctor.name} again
      </Link>
    </div>
  );
}

/** What stays booked when the doctor visit is cancelled. */
function testsKept({ labOrder: o, homeCollection: c }: CombinedBooking) {
  if (o) return o.status === 'cancelled' ? undefined : `Your lab tests stay booked for ${day(o.date)}.`;
  if (c && !['cancelled', 'rejected', 'expired'].includes(c.status))
    return `Your home sample collection stays booked for ${day(c.date)}.`;
  return undefined;
}

function VisitActions({
  booking,
  onMove,
  onViewPrescription,
  onCancel,
}: {
  booking: CombinedBooking;
  onMove: () => void;
  onViewPrescription: () => void;
  onCancel: (item: Cancelling) => void;
}) {
  const { appointment: a, cancel } = booking;
  const cancelVisit = useCancelAppointment();
  const download = useMutation({ mutationFn: () => appointmentsApi.downloadPrescription(a.id) });

  if (a.status === 'completed')
    return a.hasPrescription ? (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {download.isError && (
          <p role="alert" className="basis-full text-sm text-red-700">
            {getErrorMessage(download.error)}
          </p>
        )}
        <Button
          size="sm"
          variant="secondary"
          isLoading={download.isPending}
          onClick={() => download.mutate()}
        >
          {!download.isPending && <Download className="size-4" aria-hidden="true" />}
          Download prescription
        </Button>
        <Button size="sm" onClick={onViewPrescription}>
          <FileText className="size-4" aria-hidden="true" />
          View prescription
        </Button>
      </div>
    ) : (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Your prescription will appear here if the doctor adds one.</p>
        <Link to={`/my-appointments/${a.id}`} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
          View visit
        </Link>
      </div>
    );

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {a.canReschedule && (
        <Button size="sm" variant={a.status === 'missed' ? 'primary' : 'secondary'} onClick={onMove}>
          <CalendarClock className="size-4" aria-hidden="true" />
          {a.status === 'missed' && a.validUntil
            ? `Reschedule (valid till ${a.validUntil === hospitalToday() ? 'today' : day(a.validUntil)})`
            : 'Reschedule'}
        </Button>
      )}
      {cancel.appointment.allowed && (
        <Button
          size="sm"
          variant="ghost"
          className="text-red-700 hover:bg-red-50"
          onClick={() =>
            onCancel({
              title: 'Cancel the doctor visit?',
              what: `Your visit to ${a.doctor.name}`,
              keeps: testsKept(booking),
              refund: cancel.appointment.refund,
              saves: a.paymentStatus === 'unpaid' ? a.fee : 0,
              run: () => cancelVisit.mutateAsync({ id: a.id }),
            })
          }
        >
          Cancel visit
        </Button>
      )}
    </div>
  );
}

/** "Report by 15 Dec, 6:00 PM" once the sample is taken; how long it takes before that. */
function testNote(o: LabOrder, i: LabOrder['items'][number]) {
  if (o.status === 'report_ready') return undefined;
  if (i.reportExpectedAt)
    return Date.parse(i.reportExpectedAt) < Date.now()
      ? 'Report is taking longer than usual'
      : `Report expected by ${formatMoment(i.reportExpectedAt)}`;
  return [
    i.turnaroundHours && `Report in about ${formatTurnaround(i.turnaroundHours)} after the sample`,
    i.fastingHours && `${i.fastingHours} h fasting`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function LabCard({
  booking: { appointment: a, cancel },
  order: o,
  onCancel,
}: {
  booking: CombinedBooking;
  order: LabOrder;
  onCancel: (item: Cancelling) => void;
}) {
  const cancelTest = useCancelLabTest();
  const cancelOrder = useCancelLabOrder();
  const active = o.items.filter((i) => !i.cancelledAt);
  const visitKept =
    !['cancelled', 'no_show', 'expired'].includes(a.status) && 'Your doctor visit stays as it is.';
  const live = LAB_ORDER_STATUS[o.status];

  const askTest = (i: LabOrder['items'][number]) => {
    const others = active.length - 1;
    onCancel({
      title: 'Cancel this test?',
      what: i.name,
      keeps:
        [others > 0 && `${countTests(others)} and everything else stay booked.`, others === 0 && visitKept]
          .filter(Boolean)
          .join(' ') || undefined,
      refund: cancel.tests[i.testId]?.refund ?? 0,
      saves: o.paymentStatus === 'unpaid' ? Math.min(i.price, o.total) : 0,
      run: () => cancelTest.mutateAsync({ id: o.id, testId: i.testId }),
    });
  };

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="space-y-4 p-4 sm:p-5">
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4 text-slate-400" aria-hidden="true" />
            {o.sampleCollectedAt
              ? `Sample given ${formatMoment(o.sampleCollectedAt)}`
              : `Sample on ${day(o.date)}`}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Ticket className="size-4 text-slate-400" aria-hidden="true" />
            {o.orderNo}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4 text-slate-400" aria-hidden="true" />
            {o.branch.name}
          </span>
        </p>
        <OrderProgress status={o.status} expiryRefund={o.expiryRefund} />

        <ul
          className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm"
          aria-label="Tests"
        >
          {o.items.map((i) => {
            const gone = Boolean(i.cancelledAt) || o.status === 'cancelled';
            const note = !gone && testNote(o, i);
            return (
              <li key={i.testId} className="flex items-start justify-between gap-3 px-3.5 py-3">
                <div className="min-w-0 space-y-0.5">
                  <p className={gone ? 'text-slate-400 line-through' : 'font-medium text-slate-900'}>
                    {i.name}
                  </p>
                  {gone ? (
                    <Badge tone="neutral">
                      Cancelled
                      {i.refundAmount ? ` · ${formatCurrency(i.refundAmount)} refund` : ''}
                    </Badge>
                  ) : (
                    <Badge tone={live.tone} icon={live.icon}>
                      {live.label}
                    </Badge>
                  )}
                  {note && <p className="text-xs text-slate-500">{note}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className={gone ? 'text-slate-400' : 'text-slate-700'}>
                    {formatCurrency(i.price)}
                  </span>
                  {cancel.tests[i.testId]?.allowed && (
                    <button
                      type="button"
                      aria-label={`Cancel ${i.name}`}
                      onClick={() => askTest(i)}
                      className="-mr-1 rounded px-1 py-0.5 text-xs font-medium text-red-700 hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {o.status !== 'cancelled' && <Reports order={o} />}
      </div>
      {cancel.labOrder?.allowed && active.length > 1 && (
        <footer className="flex justify-end border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
          <Button
            size="sm"
            variant="ghost"
            className="text-red-700 hover:bg-red-50"
            onClick={() =>
              onCancel({
                title: 'Cancel all lab tests?',
                what: `All ${active.length} lab tests`,
                keeps: visitKept || undefined,
                refund: cancel.labOrder?.refund ?? 0,
                saves: o.paymentStatus === 'unpaid' ? o.total : 0,
                run: () => cancelOrder.mutateAsync({ id: o.id }),
              })
            }
          >
            Cancel all tests
          </Button>
        </footer>
      )}
    </article>
  );
}

function Reports({ order: o }: { order: LabOrder }) {
  const open = useDownloadReport();
  if (o.reportsLocked)
    return (
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <Lock className="size-4 text-slate-500" aria-hidden="true" />
        Your report is ready. Pay for the tests below to open it.
      </p>
    );
  if (o.reports.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {o.reports.map((r) => (
          <Button
            key={r.id}
            size="sm"
            aria-label={`Download report ${r.fileName}`}
            isLoading={open.isPending && open.variables.reportId === r.id}
            onClick={() => open.mutate({ id: o.id, reportId: r.id, fileName: r.fileName })}
          >
            <Download className="size-4" aria-hidden="true" />
            <span className="max-w-56 truncate">
              Download report{o.reports.length > 1 ? `: ${r.fileName}` : ''}
            </span>
          </Button>
        ))}
      </div>
      {open.isError && <Alert tone="error">{getErrorMessage(open.error)}</Alert>}
    </div>
  );
}

function Money({ booking: b }: { booking: CombinedBooking }) {
  const { appointment: a, labOrder: o, homeVisit: v, homeCollection: c, money: m } = b;
  const bill = useContinueToBill({ to: bookingPath(b.id) });
  const visitOn = v
    ? !['cancelled', 'expired'].includes(v.status)
    : !['cancelled', 'no_show', 'expired'].includes(a.status);
  // Booked in the app: confirmed by the online payment, held until then.
  const holdUntil = heldUntil(b);
  // Everything still to pay, in one payment.
  const pay = () => bill.go(billItems(b), bookingPath(b.id));
  const lines = [
    visitOn && { label: DOCTOR_PART[b.doctorAt], amount: v ? v.total : a.fee },
    o &&
      o.status !== 'cancelled' && {
        label: `Lab tests${o.discount > 0 ? ` (${formatCurrency(o.discount)} off)` : ''}`,
        amount: o.total,
      },
    c &&
      !['cancelled', 'rejected', 'expired'].includes(c.status) && { label: TESTS_PART.home, amount: c.total },
  ].filter((l): l is { label: string; amount: number } => Boolean(l));

  return (
    <Section icon={Receipt} title="Payment & refunds">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:p-5">
        <dl className="space-y-2.5">
          {lines.map((l) => (
            <Amount key={l.label} label={l.label} amount={l.amount} />
          ))}
          <div className="flex items-center justify-between gap-4 rounded-lg bg-brand-50 px-3.5 py-2.5 font-semibold text-brand-900 ring-1 ring-brand-100">
            <dt>Total</dt>
            <dd className="tabular text-base">{formatCurrency(m.total)}</dd>
          </div>
          {m.paid > 0 && <Amount label="Paid" amount={m.paid} tone="text-emerald-700" />}
          {m.refunded > 0 && <Amount label="Refunded" amount={m.refunded} />}
          {m.refundPending > 0 && <Amount label="Refund on its way" amount={m.refundPending} />}
          {m.due > 0 && <Amount label="Still to pay" amount={m.due} strong />}
        </dl>

        {m.refunds.length > 0 && (
          <ul className="space-y-2.5 border-t border-slate-100 pt-3" aria-label="Refunds">
            {m.refunds.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-slate-800">{r.label}</p>
                  <p className="text-xs text-slate-500">
                    {formatMoment(r.createdAt)} ·{' '}
                    {r.method === 'online' ? 'paid online' : 'paid at the hospital'}
                  </p>
                  <Badge tone={r.status === 'failed' ? 'info' : REFUND_STATUS[r.status].tone}>
                    {REFUND_STATUS[r.status].label}
                  </Badge>
                </div>
                <span className="tabular shrink-0 font-medium text-slate-900">
                  {formatCurrency(r.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {(m.due > 0 || m.invoices.length > 0) && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {m.invoices.map((i) => (
              <ReceiptButton
                key={i.paymentId}
                payment={{ id: i.paymentId, receiptNo: i.receiptNo, status: 'paid' }}
                label={m.invoices.length > 1 ? `Invoice ${i.receiptNo}` : 'Download invoice'}
              />
            ))}
            {m.due > 0 && (
              <Button size="sm" isLoading={bill.isPending} onClick={pay}>
                Pay {formatCurrency(m.due)}
              </Button>
            )}
          </div>
        )}
        {m.due > 0 &&
          (holdUntil ? (
            <p className="text-right text-xs font-medium text-amber-800">
              Not confirmed yet. Pay by {clockTime(holdUntil)} to confirm, or the booking is released.
            </p>
          ) : (
            b.doctorAt === 'hospital' &&
            b.testsAt === 'lab' && (
              <p className="text-right text-xs text-slate-500">Or pay at the reception when you arrive.</p>
            )
          ))}
        {bill.error && <Alert tone="error">{getErrorMessage(bill.error)}</Alert>}
        {b.status === 'cancelled' && (
          <Link to="/book-appointment" className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book again
          </Link>
        )}
      </div>
    </Section>
  );
}

/** A video call or home visit: shown here, joined, moved or cancelled on its own page. */
function DoctorElsewhere({ booking: b }: { booking: CombinedBooking }) {
  const { appointment: a, homeVisit: v } = b;
  return (
    <PartCard
      badge={v ? <HomeVisitStatusBadge visit={v} /> : <AppointmentStatusBadge appointment={a} forPatient />}
      facts={[
        a.doctor.name,
        `${day(a.date)}, ${formatTimeOfDay(a.time)}`,
        v ? `Home visit ${v.visitNo}` : 'By video call: join from the consultation page',
      ]}
      to={v ? `/my-home-visits/${v.id}` : b.consultationId && `/my-consultations/${b.consultationId}`}
      action={v ? 'Open home visit' : 'Open consultation'}
    />
  );
}

/** Tests collected at home: shown here, moved or cancelled on their own page. */
function CollectionCard({ booking: b }: { booking: CombinedBooking }) {
  const c = b.homeCollection;
  if (!c) return null;
  return (
    <PartCard
      badge={<BookingStatusBadge status={c.status} patient />}
      facts={[
        `${day(c.date)}, ${formatTimeOfDay(c.slotStart)} to ${formatTimeOfDay(c.slotEnd)}`,
        c.address,
        `${c.bookingNo} · ${c.tests.map((t) => t.name).join(', ')}`,
      ]}
      to={`/my-home-collections/${c.id}`}
      action="Open home collection"
    />
  );
}

function PartCard({
  badge,
  facts,
  to,
  action,
}: {
  badge: ReactNode;
  facts: string[];
  to?: string;
  action: string;
}) {
  return (
    <article className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <ul className="min-w-0 space-y-1 text-sm">
          {facts.map((f, i) => (
            <li key={f} className={i === 0 ? 'font-medium text-slate-900' : 'text-slate-600'}>
              {f}
            </li>
          ))}
        </ul>
        {badge}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Move or cancel it from its own page: the other part stays booked.
        </p>
        {to && (
          <Link to={to} className={buttonStyles({ variant: 'secondary', size: 'sm' })}>
            {action}
          </Link>
        )}
      </div>
    </article>
  );
}

function Amount({
  label,
  amount,
  strong,
  tone,
}: {
  label: string;
  amount: number;
  strong?: boolean;
  /** A text colour for the row (e.g. paid in green). */
  tone?: string;
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-4 px-0.5',
        strong ? 'font-semibold text-slate-900' : 'text-slate-600',
        tone,
      )}
    >
      <dt>{label}</dt>
      <dd className="tabular">{formatCurrency(amount)}</dd>
    </div>
  );
}
