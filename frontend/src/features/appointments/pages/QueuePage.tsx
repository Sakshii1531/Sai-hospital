import { BellRing, CheckCircle2, MonitorPlay, UserRound } from 'lucide-react';

import { FilterSelect } from '@/components/data';
import { EmptyState, PageLoader, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, PageHeader, Stat, StatGroup, Tooltip } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDoctorOptions } from '@/features/doctors';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, QueueBoard, Schemas } from '@/types/api';

import { useCallIn, useMyDay, useQueueBoard, useSetAppointmentStatus } from '../api';
import { AppointmentActionButton } from '../components/AppointmentActionButton';
import { AppointmentStatusBadge } from '../components/AppointmentStatusBadge';
import { ConsultationProgress } from '../components/ConsultationProgress';
import { MissedAppointmentsPanel } from '../components/MissedAppointmentsPanel';
import { PriorityBadge } from '../components/PriorityBadge';
import { appointmentActions } from '../status';

const dateInputClass =
  'h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';

const whoFor = (a: Appointment) => a.forMember?.name ?? a.patient.name;

/**
 * Front desk: one doctor's live queue. "Call in" sends the next patient to the doctor; patients
 * follow the queue on their phones (now serving, people ahead, expected time). Refreshes every
 * 15 seconds.
 */
export function QueuePage() {
  const { get, set } = useListParams();
  const branches = useBranchOptions();
  const doctors = useDoctorOptions(orUndefined(get('branchId')));
  // A doctor opens their own queue, everyone else the first doctor's.
  const myDay = useMyDay();
  const doctorId = get('doctorId') || (myDay.isPending ? undefined : (myDay.data?.doctor?.id ?? doctors[0]?.value));
  const today = hospitalToday();
  const date = get('date') || today;
  const board = useQueueBoard({ doctorId, date });
  const callIn = useCallIn();
  const setStatus = useSetAppointmentStatus();
  const error = callIn.error ?? setStatus.error;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Live queue"
        description="Call patients in to the doctor. Patients follow the queue on their phones."
      />
      <div className="flex flex-wrap gap-2">
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(branchId) => set({ branchId, doctorId: undefined })}
          options={branches}
        />
        <FilterSelect
          label="Choose a doctor"
          value={doctorId ?? ''}
          onChange={(id) => set({ doctorId: id })}
          options={doctors}
        />
        <input
          type="date"
          aria-label="Date"
          className={dateInputClass}
          value={date}
          onChange={(e) => set({ date: e.target.value || undefined })}
        />
        {date !== today && (
          <Button variant="secondary" onClick={() => set({ date: undefined })}>
            Today
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}

      <MissedAppointmentsPanel branchId={orUndefined(get('branchId'))} />

      {myDay.isPending && !doctorId ? (
        <PageLoader />
      ) : !doctorId ? (
        <EmptyState title="No doctors yet" description="Add doctors to run their queues." />
      ) : (
        <QueryState query={board}>
          {(b) => (
            <Board
              board={b}
              isToday={date === today}
              now={board.dataUpdatedAt}
              dimmed={board.isPlaceholderData}
              calling={callIn.isPending ? callIn.variables.id : undefined}
              updating={setStatus.isPending ? setStatus.variables.id : undefined}
              onCall={(a) => callIn.mutate({ id: a.id })}
              onStatus={(a, status) => {
                if (status === 'cancelled' && !window.confirm(`Cancel ${whoFor(a)}'s appointment?`)) return;
                if (
                  status === 'missed' &&
                  !window.confirm(
                    `Mark ${whoFor(a)} as “Did not come”? The slot is let go; the booking stays valid for a new time or a walk-in.`,
                  )
                )
                  return;
                setStatus.mutate({ id: a.id, status });
              }}
            />
          )}
        </QueryState>
      )}
    </div>
  );
}

function Board({
  board: b,
  isToday,
  now,
  dimmed,
  calling,
  updating,
  onCall,
  onStatus,
}: {
  board: QueueBoard;
  isToday: boolean;
  now: number;
  dimmed: boolean;
  calling?: string;
  updating?: string;
  onCall: (a: Appointment) => void;
  onStatus: (a: Appointment, status: Schemas['UpdateAppointmentStatusRequest']['status']) => void;
}) {
  const serving = b.entries.find((e) => e.id === b.nowServingId);
  const next = b.entries.find((e) => e.id === b.nextId);

  return (
    <div className={cn('grid gap-5 lg:grid-cols-[22rem_1fr]', dimmed && 'opacity-60')}>
      <div className="space-y-4">
        {/* Now serving */}
        <section className="overflow-hidden rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-brand-100 uppercase">
            <MonitorPlay className="size-4" aria-hidden="true" />
            Now serving · {b.doctor.name}
          </p>
          {serving ? (
            <>
              <p className="tabular mt-3 text-5xl font-bold">#{serving.token}</p>
              <p className="mt-1 truncate text-lg font-medium">{whoFor(serving)}</p>
              <p className="text-sm text-brand-100">
                {serving.missedSlotAt
                  ? `Arrived ${formatTimeOfDay(serving.time)}`
                  : `${formatTimeOfDay(serving.time)} slot`}
              </p>
              {isToday && serving.calledAt && (
                <ConsultationProgress calledAt={serving.calledAt} slotMinutes={b.slotMinutes} now={now} />
              )}
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                isLoading={updating === serving.id}
                onClick={() => onStatus(serving, 'completed')}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Consultation done
              </Button>
            </>
          ) : (
            <p className="mt-3 text-sm text-brand-100">
              Nobody is with the doctor. Call the next patient in when the doctor is ready.
            </p>
          )}
        </section>

        {/* Call next */}
        {isToday && (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Up next</p>
            {next ? (
              <>
                <p className="mt-2 flex items-center gap-2 font-semibold text-slate-900">
                  <span className="tabular rounded bg-slate-100 px-1.5 font-mono text-sm">#{next.token}</span>
                  <span className="truncate">{whoFor(next)}</span>
                  <PriorityBadge priority={next.priority} />
                </p>
                <Button className="mt-3 w-full" isLoading={calling === next.id} onClick={() => onCall(next)}>
                  <BellRing className="size-4" aria-hidden="true" />
                  Call next patient
                </Button>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No one has checked in yet. Check patients in as they arrive, or call one in from the list.
              </p>
            )}
          </section>
        )}

        <StatGroup className="grid-cols-2">
          <Stat label="Waiting" value={b.summary.waiting} />
          <Stat label="Arrived" value={b.summary.arrived} />
          <Stat label="Completed" value={b.summary.completed} />
          <Stat label="Did not come" value={b.summary.noShow} />
        </StatGroup>
      </div>

      {/* The day's queue */}
      {b.entries.length === 0 ? (
        <EmptyState
          title="No appointments"
          description={`${b.doctor.name} has no visits on ${formatDate(b.date, { weekday: 'long', day: 'numeric', month: 'short' })}.`}
        />
      ) : (
        <ol className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {b.entries.map((a) => {
            const isServing = a.id === b.nowServingId;
            const canCall = isToday && !isServing && (a.status === 'booked' || a.status === 'checked_in');
            const done = ['completed', 'no_show', 'missed', 'expired'].includes(a.status);
            return (
              <li
                key={a.id}
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3',
                  isServing && 'bg-brand-50/70',
                  done && 'text-slate-500',
                )}
              >
                <span
                  className={cn(
                    'tabular inline-flex h-9 min-w-11 items-center justify-center rounded-lg border font-mono text-sm font-semibold',
                    isServing
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700',
                  )}
                >
                  #{a.token}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate font-medium', !done && 'text-slate-900')}>
                    {whoFor(a)}
                    <PriorityBadge priority={a.priority} />
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span>
                      {a.missedSlotAt ? `Arrived ${formatTimeOfDay(a.time)}` : formatTimeOfDay(a.time)}
                    </span>
                    {a.missedSlotAt && (
                      <span className="text-amber-700">
                        Late · booked for {formatDate(a.missedSlotAt, { day: 'numeric', month: 'short' })}
                      </span>
                    )}
                    {a.forMember && (
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="size-3" aria-hidden="true" />
                        booked by {a.patient.name}
                      </span>
                    )}
                  </p>
                </div>
                {isServing ? (
                  <Badge tone="success" icon={MonitorPlay}>
                    With doctor
                  </Badge>
                ) : a.calledAt && a.status === 'checked_in' ? (
                  <Badge tone="info">Called</Badge>
                ) : (
                  <AppointmentStatusBadge appointment={a} />
                )}
                <div className="flex flex-wrap justify-end gap-1">
                  {canCall && (
                    <Tooltip
                      content={
                        a.status === 'booked'
                          ? 'Checks the patient in and sends them to the doctor.'
                          : 'Send this patient to the doctor now.'
                      }
                    >
                      <Button size="sm" isLoading={calling === a.id} onClick={() => onCall(a)}>
                        Call in
                      </Button>
                    </Tooltip>
                  )}
                  {appointmentActions(a)
                    // Cancel lives on Appointments; "Complete" only once the patient was called in.
                    .filter(
                      (action) =>
                        action.status !== 'cancelled' && (action.status !== 'completed' || a.calledAt),
                    )
                    .map((action) => (
                      <AppointmentActionButton
                        key={action.status}
                        action={action}
                        busy={updating === a.id}
                        onRun={() => onStatus(a, action.status)}
                      />
                    ))}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
