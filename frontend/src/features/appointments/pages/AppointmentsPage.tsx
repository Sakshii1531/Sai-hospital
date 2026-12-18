import { Ban, CalendarClock, Eye, Plus, Undo2, UserX, type LucideIcon } from 'lucide-react';
import { useState } from 'react';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { ActionMenu, Alert, Button, Modal, PageHeader, Tooltip, type ActionMenuItem } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDoctorOptions } from '@/features/doctors';
import { ForMemberTag } from '@/features/family';
import { RecordPaymentModal, type CounterPaymentItem } from '@/features/payments';
import { OpenConsultationButton } from '@/features/teleconsult';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { useIsDesktop } from '@/hooks/use-media-query';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { contactLine, formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, AppointmentStatus } from '@/types/api';

import { useAppointments, useReopen, useSetAppointmentStatus } from '../api';
import { AdminBookingForm } from '../components/AdminBookingForm';
import { AppointmentActionsCard } from '../components/AppointmentActionsCard';
import { AppointmentActionButton } from '../components/AppointmentActionButton';
import { AppointmentDetailsModal } from '../components/AppointmentDetailsModal';
import { AppointmentPayment } from '../components/AppointmentPayment';
import { AppointmentStatusBadge } from '../components/AppointmentStatusBadge';
import { MissedAppointmentsPanel } from '../components/MissedAppointmentsPanel';
import { RescheduleModal } from '../components/RescheduleModal';
import { PriorityBadge } from '../components/PriorityBadge';
import { TokenTag, VideoTag } from '../components/VideoTag';
import { APPOINTMENT_STATUS_OPTIONS, appointmentActions, type AppointmentAction } from '../status';

/** Icons in the "⋯" menu. */
const MENU_ICONS: Partial<Record<AppointmentAction['status'], LucideIcon>> = {
  no_show: UserX,
  missed: UserX,
  cancelled: Ban,
  booked: Undo2,
};

const dateInputClass =
  'h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';

/** Home visits are moved, run and paid on the Home visits page. */
const isClinicVisit = (a: Appointment) => (a.mode ?? 'in_person') === 'in_person';

export function AppointmentsPage() {
  const isDesktop = useIsDesktop();
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const doctors = useDoctorOptions(orUndefined(get('branchId')));
  const query = useAppointments({
    page,
    limit: 25,
    branchId: orUndefined(get('branchId')),
    doctorId: orUndefined(get('doctorId')),
    patientId: orUndefined(get('patientId')), // set by the Patients page link
    date: orUndefined(get('date')),
    status: orUndefined(get('status')) as AppointmentStatus | undefined,
    mode: orUndefined(get('type')) as Appointment['mode'] | undefined,
    paymentStatus: orUndefined(get('paymentStatus')) as Appointment['paymentStatus'] | undefined,
  });
  const setStatus = useSetAppointmentStatus();
  const reopen = useReopen();
  const [booking, setBooking] = useState(false);
  const [paying, setPaying] = useState<CounterPaymentItem | null>(null);
  const [viewing, setViewing] = useState<Appointment | null>(null);
  const [moving, setMoving] = useState<Appointment | null>(null);

  const run = (a: Appointment, status: AppointmentAction['status']) => {
    if (status === 'cancelled' && !window.confirm(`Cancel ${a.patient.name}'s appointment?`)) return;
    if (
      status === 'missed' &&
      !window.confirm(
        `Mark ${a.patient.name} as “Did not come”? The slot is let go; the booking stays valid for a new time or a walk-in.`,
      )
    )
      return;
    setStatus.mutate({ id: a.id, status });
  };

  /** The less used actions: the row's "⋯" menu. */
  const moreActions = (a: Appointment): ActionMenuItem[] => [
    // Video calls are moved, cancelled and refunded on their own page.
    ...((a.status === 'booked' || a.status === 'missed') && isClinicVisit(a)
      ? [
          {
            label: a.status === 'missed' ? 'Pick a new time' : 'Reschedule',
            icon: CalendarClock,
            onSelect: () => {
              setViewing(null);
              setMoving(a);
            },
          },
        ]
      : []),
    ...(a.undoUntil && Date.parse(a.undoUntil) > query.dataUpdatedAt
      ? [{ label: 'Undo “Completed”', icon: Undo2, onSelect: () => reopen.mutate({ id: a.id }) }]
      : []),
    ...appointmentActions(a)
      .filter((action) => action.quiet)
      .map((action) => ({
        label: action.label,
        icon: MENU_ICONS[action.status] ?? Undo2,
        danger: action.status === 'cancelled',
        blockedReason: action.blockedReason,
        onSelect: () => run(a, action.status),
      })),
  ];

  /** App bookings waiting for their online payment are not paid at the counter. */
  const canTakePayment = (a: Appointment) =>
    isClinicVisit(a) &&
    a.paymentStatus === 'unpaid' &&
    !['cancelled', 'no_show', 'expired', 'pending_payment'].includes(a.status);
  const takePayment = (a: Appointment) =>
    setPaying({
      purpose: 'appointment',
      referenceId: a.id,
      amount: a.fee,
      title: `Consultation · ${a.patient.name} · ${a.doctor.name}`,
    });

  /** One line per row: view, the next step, and everything else in the "⋯" menu. */
  const rowActions = (a: Appointment) => {
    const who = a.forMember?.name ?? a.patient.name;
    const isVideo = a.mode === 'video';
    const busy = setStatus.isPending && setStatus.variables.id === a.id;
    const actions = appointmentActions(a);
    const more = moreActions(a);
    return (
      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
        <Button
          size="sm"
          variant="ghost"
          aria-label={`View ${who}'s appointment`}
          onClick={() => setViewing(a)}
        >
          <Eye className="size-4" aria-hidden="true" />
          View
        </Button>
        {isVideo && (
          <OpenConsultationButton
            appointmentId={a.id}
            date={a.date}
            ended={!['pending_payment', 'booked', 'checked_in'].includes(a.status)}
          />
        )}
        {canTakePayment(a) && (
          <Tooltip
            content={`Record the ${formatCurrency(a.fee)} fee paid at the counter by cash, card or UPI.`}
          >
            <Button size="sm" onClick={() => takePayment(a)}>
              Take payment
            </Button>
          </Tooltip>
        )}
        {actions
          .filter((action) => !action.quiet)
          .map((action) => (
            <AppointmentActionButton
              key={action.status}
              action={action}
              busy={busy}
              onRun={() => run(a, action.status)}
            />
          ))}
        {more.length > 0 ? (
          <ActionMenu label={`More actions for ${who}`} items={more} disabled={busy} />
        ) : (
          // Keeps the buttons of every row in line.
          <span aria-hidden="true" className="w-8 shrink-0" />
        )}
      </div>
    );
  };

  const columns: Column<Appointment>[] = [
    {
      header: 'Token',
      className: 'w-16',
      cell: (a) => <TokenTag appointment={a} />,
    },
    {
      header: 'Patient',
      cell: (a) => (
        <>
          <p className="font-medium">
            {a.patient.name}
            <PriorityBadge priority={a.priority} />
          </p>
          <p className="text-xs text-slate-500">{contactLine(a.patient)}</p>
          {a.forMember && <ForMemberTag member={a.forMember} className="mt-1" />}
        </>
      ),
    },
    {
      header: 'Doctor',
      cell: (a) => (
        <>
          <p>{a.doctor.name}</p>
          {a.mode === 'video' ? (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
              {a.department.name}
              <VideoTag />
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              {a.department.name} · {a.branch.name}
            </p>
          )}
        </>
      ),
    },
    {
      header: 'When',
      cell: (a) => (
        <>
          <p className="whitespace-nowrap">{formatTimeOfDay(a.time)}</p>
          <p className="text-xs text-slate-500">{formatDate(a.date, { day: 'numeric', month: 'short' })}</p>
          {a.missedSlotAt && (
            <p className="text-xs text-amber-700">
              Late · booked for {formatDate(a.missedSlotAt, { day: 'numeric', month: 'short' })}
            </p>
          )}
        </>
      ),
    },
    {
      header: 'Fee',
      cell: (a) => (
        <div className="space-y-1">
          <p>{formatCurrency(a.fee)}</p>
          <AppointmentPayment appointment={a} />
        </div>
      ),
    },
    { header: 'Status', cell: (a) => <AppointmentStatusBadge appointment={a} /> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: rowActions,
    },
  ];

  /** Phones: who, with whom, and "View" for the rest. */
  const phoneColumns: Column<Appointment>[] = [
    {
      header: 'Token',
      className: 'w-16 pr-1 pl-3',
      cell: (a) => <TokenTag appointment={a} />,
    },
    {
      header: 'Patient',
      className: 'px-2 break-words',
      cell: (a) => <p className="font-medium">{a.forMember?.name ?? a.patient.name}</p>,
    },
    { header: 'Doctor', className: 'px-2 break-words', cell: (a) => a.doctor.name },
    {
      header: 'Details',
      className: 'w-20 pr-3 pl-1 text-right',
      cell: (a) => (
        <Button
          size="sm"
          variant="secondary"
          aria-label={`View ${a.forMember?.name ?? a.patient.name}'s appointment`}
          onClick={() => setViewing(a)}
        >
          View
        </Button>
      ),
    },
  ];

  /** Phones: the row's actions, inside the details. Another dialog takes the place of this one. */
  const detailsActions = (a: Appointment) => {
    const failed =
      setStatus.isError && setStatus.variables.id === a.id
        ? setStatus.error
        : reopen.isError && reopen.variables.id === a.id
          ? reopen.error
          : null;
    return (
      <AppointmentActionsCard
        actions={appointmentActions(a).filter((action) => !action.quiet)}
        more={moreActions(a)}
        onRun={(status) => run(a, status)}
        onTakePayment={
          canTakePayment(a)
            ? () => {
                setViewing(null);
                takePayment(a);
              }
            : undefined
        }
        busy={setStatus.isPending || reopen.isPending}
        error={failed ? getErrorMessage(failed) : undefined}
      />
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Appointments"
        description="Hospital visits and video calls across branches. Check patients in as they arrive and close visits when done."
        actions={
          <Button onClick={() => setBooking(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New appointment
          </Button>
        }
      />
      {/* Phones: an even two-column grid (dense, so the types sit beside the branches). */}
      <div className="flex flex-wrap gap-2 max-md:grid max-md:grid-flow-dense max-md:grid-cols-2">
        <input
          type="date"
          aria-label="Date"
          className={cn(dateInputClass, 'max-lg:h-10 max-md:w-full max-md:min-w-0')}
          value={get('date')}
          onChange={(e) => set({ date: e.target.value })}
        />
        <Button variant="secondary" onClick={() => set({ date: hospitalToday() })}>
          Today
        </Button>
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(branchId) => set({ branchId, doctorId: undefined })}
          options={branches}
        />
        <FilterSelect
          label="All doctors"
          value={get('doctorId')}
          onChange={(doctorId) => set({ doctorId })}
          options={doctors}
          className="max-md:col-span-2"
        />
        <FilterSelect
          label="All types"
          value={get('type')}
          onChange={(type) => set({ type })}
          options={[
            { value: 'in_person', label: 'Hospital visits' },
            { value: 'video', label: 'Video calls' },
          ]}
        />
        <FilterSelect
          label="Any status"
          value={get('status')}
          onChange={(status) => set({ status })}
          options={APPOINTMENT_STATUS_OPTIONS}
        />
        <FilterSelect
          label="Any payment"
          value={get('paymentStatus')}
          onChange={(paymentStatus) => set({ paymentStatus })}
          options={[
            { value: 'unpaid', label: 'Unpaid' },
            { value: 'paid', label: 'Paid' },
            { value: 'waived', label: 'Free' },
          ]}
        />
      </div>
      {get('patientId') && (
        <Alert
          tone="info"
          action={
            <Button size="sm" variant="ghost" onClick={() => set({ patientId: undefined })}>
              Show all patients
            </Button>
          }
        >
          Showing one patient's appointments.
        </Alert>
      )}
      <MissedAppointmentsPanel
        branchId={orUndefined(get('branchId'))}
        onView={setViewing}
        onReschedule={setMoving}
      />
      {setStatus.isError && <Alert tone="error">{getErrorMessage(setStatus.error)}</Alert>}
      {reopen.isError && <Alert tone="error">{getErrorMessage(reopen.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No appointments found" description="Try another date or clear the filters." />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={isDesktop ? columns : phoneColumns}
            rows={items}
            rowKey={(a) => a.id}
            minWidth={isDesktop ? 940 : 0}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="appointments" />}
          />
        )}
      </QueryState>
      <AppointmentDetailsModal
        appointment={viewing}
        onClose={() => setViewing(null)}
        actions={isDesktop ? undefined : detailsActions}
      />
      <RecordPaymentModal item={paying} onClose={() => setPaying(null)} />
      <RescheduleModal appointment={moving} onClose={() => setMoving(null)} asStaff />
      <Modal open={booking} onClose={() => setBooking(false)} title="New appointment" size="lg">
        <AdminBookingForm onDone={() => setBooking(false)} />
      </Modal>
    </div>
  );
}
