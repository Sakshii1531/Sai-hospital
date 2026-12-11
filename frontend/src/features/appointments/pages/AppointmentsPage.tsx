import { Plus } from 'lucide-react';
import { useState } from 'react';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader, Tooltip } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDoctorOptions } from '@/features/doctors';
import { ForMemberTag } from '@/features/family';
import { RecordPaymentModal, type CounterPaymentItem } from '@/features/payments';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { contactLine, formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, AppointmentStatus } from '@/types/api';

import { useAppointments, useSetAppointmentStatus } from '../api';
import { AdminBookingForm } from '../components/AdminBookingForm';
import { AppointmentActionButton } from '../components/AppointmentActionButton';
import { AppointmentPayment } from '../components/AppointmentPayment';
import { AppointmentStatusBadge } from '../components/AppointmentStatusBadge';
import { MissedAppointmentsPanel } from '../components/MissedAppointmentsPanel';
import { RescheduleModal } from '../components/RescheduleModal';
import { PriorityBadge } from '../components/PriorityBadge';
import { APPOINTMENT_STATUS_OPTIONS, appointmentActions } from '../status';

const dateInputClass =
  'h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';

export function AppointmentsPage() {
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
    paymentStatus: orUndefined(get('paymentStatus')) as Appointment['paymentStatus'] | undefined,
  });
  const setStatus = useSetAppointmentStatus();
  const [booking, setBooking] = useState(false);
  const [paying, setPaying] = useState<CounterPaymentItem | null>(null);
  const [moving, setMoving] = useState<Appointment | null>(null);

  const columns: Column<Appointment>[] = [
    {
      header: 'Token',
      className: 'w-16',
      cell: (a) => (
        <span className="tabular inline-flex h-7 min-w-9 items-center justify-center rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-xs font-medium text-slate-700">
          {a.token}
        </span>
      ),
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
          <p className="text-xs text-slate-500">
            {a.department.name} · {a.branch.name}
          </p>
        </>
      ),
    },
    {
      header: 'When',
      cell: (a) => (
        <>
          <p>{formatTimeOfDay(a.time)}</p>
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
    { header: 'Status', cell: (a) => <AppointmentStatusBadge status={a.status} /> },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (a) => (
        <div className="flex flex-wrap justify-end gap-1">
          {a.paymentStatus === 'unpaid' && a.status !== 'cancelled' && a.status !== 'no_show' && (
            <Tooltip
              content={`Record the ${formatCurrency(a.fee)} fee paid at the counter by cash, card or UPI.`}
            >
              <Button
                size="sm"
                onClick={() =>
                  setPaying({
                    purpose: 'appointment',
                    referenceId: a.id,
                    amount: a.fee,
                    title: `Consultation · ${a.patient.name} · ${a.doctor.name}`,
                  })
                }
              >
                Take payment
              </Button>
            </Tooltip>
          )}
          {a.status === 'booked' && (
            <Tooltip content="Move to another date or time with the same doctor. Fee and payment stay as they are.">
              <Button size="sm" variant="ghost" onClick={() => setMoving(a)}>
                Reschedule
              </Button>
            </Tooltip>
          )}
          {appointmentActions(a).map((action) => (
            <AppointmentActionButton
              key={action.status}
              action={action}
              busy={setStatus.isPending && setStatus.variables.id === a.id}
              onRun={() => {
                if (
                  action.status === 'cancelled' &&
                  !window.confirm(`Cancel ${a.patient.name}'s appointment?`)
                )
                  return;
                if (action.status === 'no_show' && !window.confirm(`Mark ${a.patient.name} as a no-show?`))
                  return;
                setStatus.mutate({ id: a.id, status: action.status });
              }}
            />
          ))}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Appointments"
        description="Every booking across branches. Check patients in as they arrive and close visits when done."
        actions={
          <Button onClick={() => setBooking(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New appointment
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2">
        <input
          type="date"
          aria-label="Date"
          className={dateInputClass}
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
      <MissedAppointmentsPanel branchId={orUndefined(get('branchId'))} />
      {setStatus.isError && <Alert tone="error">{getErrorMessage(setStatus.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No appointments found" description="Try another date or clear the filters." />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(a) => a.id}
            minWidth={1000}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="appointments" />}
          />
        )}
      </QueryState>
      <RecordPaymentModal item={paying} onClose={() => setPaying(null)} />
      <RescheduleModal appointment={moving} onClose={() => setMoving(null)} asStaff />
      <Modal open={booking} onClose={() => setBooking(false)} title="New appointment" size="lg">
        <AdminBookingForm onDone={() => setBooking(false)} />
      </Modal>
    </div>
  );
}
