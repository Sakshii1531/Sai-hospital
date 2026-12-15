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
  appointmentsApi,
  PrescriptionModal,
  RescheduleModal,
  useCancelAppointment,
} from '@/features/appointments';
import { formatTurnaround } from '@/features/diagnostics';
import { ForMemberTag } from '@/features/family';
import {
  LAB_ORDER_STATUS,
  OrderProgress,
  useCancelLabOrder,
  useCancelLabTest,
  useDownloadReport,
} from '@/features/lab-orders';
import { ItemPaymentBadge, ReceiptButton, REFUND_STATUS } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { clockTime, formatCurrency, formatDate, formatMoment, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { CombinedBooking, LabOrder } from '@/types/api';

import { useBooking } from '../api';
import { CancelDialog, type Cancelling } from '../components/CancelDialog';
import { bookingPath } from '../paths';
import { BOOKING_STATUS, countTests, heldUntil } from '../status';
import { isDue, useContinueToBill } from '../use-continue-to-bill';

const day = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * A doctor visit and lab tests booked together. Each part has its own live status and actions, so
 * one can be moved, cancelled or finished without touching the other.
 */
export function BookingPage() {
  const { id = '' } = useParams();
  const query = useBooking(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Your booking" description="Doctor visit and lab tests, each with its live status." />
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
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="min-w-0 space-y-1.5">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="tabular inline-flex items-center gap-1.5 font-semibold text-slate-900">
              <Ticket className="size-4 text-brand-600" aria-hidden="true" />
              {b.bookingNo}
            </span>
            <Badge tone={status.tone} icon={status.icon}>
              {status.label}
            </Badge>
          </p>
          <p className="flex items-center gap-1.5 text-sm text-slate-600">
            <MapPin className="size-4 text-slate-400" aria-hidden="true" />
            {b.branch.name}
          </p>
          {b.forMember && <ForMemberTag member={b.forMember} />}
        </div>
        {/* The reception's QR is for confirmed bookings only. */}
        {open && !heldUntil(b) && <BookingQrButton bookingNo={b.bookingNo} />}
      </section>

      {news && <Alert tone="success">{news}</Alert>}
      <NextStep booking={b} />

      <Section icon={Stethoscope} title="Doctor consultation">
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
      </Section>

      <Section
        icon={FlaskConical}
        title="Lab tests"
        aside={o.status !== 'cancelled' && o.total > 0 && <ItemPaymentBadge status={o.paymentStatus} />}
      >
        <LabCard booking={b} onCancel={setCancelling} />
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
              (o.status === 'ordered' ? ` Your lab tests stay on ${day(o.date)}.` : ''),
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
    <section aria-label={title} className="space-y-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Icon className="size-4 text-brand-600" aria-hidden="true" />
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function VisitActions({
  booking: { appointment: a, labOrder: o, cancel },
  onMove,
  onViewPrescription,
  onCancel,
}: {
  booking: CombinedBooking;
  onMove: () => void;
  onViewPrescription: () => void;
  onCancel: (item: Cancelling) => void;
}) {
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
              keeps: o.status === 'cancelled' ? undefined : `Your lab tests stay booked for ${day(o.date)}.`,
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
  booking: { appointment: a, labOrder: o, cancel },
  onCancel,
}: {
  booking: CombinedBooking;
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
      {cancel.labOrder.allowed && active.length > 1 && (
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
                refund: cancel.labOrder.refund,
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
  const { appointment: a, labOrder: o, money: m } = b;
  const bill = useContinueToBill({ to: bookingPath(b.id) });
  const visitOn = !['cancelled', 'no_show', 'expired'].includes(a.status);
  // Booked in the app: confirmed by the online payment, held until then.
  const holdUntil = heldUntil(b);
  const pay = () =>
    bill.go(
      [
        { purpose: 'appointment', referenceId: a.id, due: visitOn && isDue(a, a.fee) },
        { purpose: 'lab_order', referenceId: o.id, due: o.status !== 'cancelled' && isDue(o, o.total) },
      ],
      bookingPath(b.id),
    );
  const lines = [
    visitOn && { label: 'Doctor consultation', amount: a.fee },
    o.status !== 'cancelled' && {
      label: `Lab tests${o.discount > 0 ? ` (${formatCurrency(o.discount)} off)` : ''}`,
      amount: o.total,
    },
  ].filter((l) => l !== false);

  return (
    <Section icon={Receipt} title="Payment & refunds">
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm sm:p-5">
        <dl className="space-y-2">
          {lines.map((l) => (
            <Amount key={l.label} label={l.label} amount={l.amount} />
          ))}
          <div className="border-t border-dashed border-slate-200 pt-2">
            <Amount label="Total" amount={m.total} strong />
          </div>
          {m.paid > 0 && <Amount label="Paid" amount={m.paid} />}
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
            <p className="text-right text-xs text-slate-500">Or pay at the reception when you arrive.</p>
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

function Amount({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div
      className={
        strong
          ? 'flex justify-between gap-4 font-semibold text-slate-900'
          : 'flex justify-between gap-4 text-slate-600'
      }
    >
      <dt>{label}</dt>
      <dd className="tabular">{formatCurrency(amount)}</dd>
    </div>
  );
}
