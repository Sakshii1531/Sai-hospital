import {
  BellRing,
  CalendarCheck,
  CheckCircle2,
  ClipboardPen,
  Clock,
  Eye,
  Hourglass,
  RefreshCw,
  Stethoscope,
  UserX,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { EmptyState, QueryState } from '@/components/feedback';
import {
  ActionMenu,
  Alert,
  Avatar,
  Button,
  buttonStyles,
  DatePicker,
  PageHeader,
  Stat,
  StatGroup,
} from '@/components/ui';
import { FilterSelect } from '@/components/data';
import { usePermissions } from '@/features/auth';
import { useDoctorOptions } from '@/features/doctors';
import { forMemberLabel } from '@/features/family';
import { ConsultationStatusBadge, useConsultations } from '@/features/teleconsult';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { clockTime, formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, Consultation, QueueBoard } from '@/types/api';

import { useCallIn, useMyDay, useReopen, useSetAppointmentStatus } from '../api';
import { AppointmentDetailsModal } from '../components/AppointmentDetailsModal';
import { ConsultationProgress } from '../components/ConsultationProgress';
import { FinishVisitDialog } from '../components/FinishVisitDialog';
import { LabTag } from '../components/LabTag';
import { PatientHistory } from '../components/PatientHistory';
import { PriorityBadge } from '../components/PriorityBadge';
import { dayGroups, lateBy, expectedCalls, spanLabel } from '../doctor-day';
import { appointmentActions } from '../status';

/** The less used buttons on the dark "With you now" card. */
const quietAction =
  'inline-flex h-9 w-full flex-1 items-center justify-center gap-1.5 rounded-md bg-white/15 text-sm font-medium whitespace-nowrap hover:bg-white/25 disabled:opacity-60';

const whoFor = (a: Appointment) => a.forMember?.name ?? a.patient.name;

/** Video calls that never became a real appointment aren't part of the doctor's day. */
const HIDDEN_CALLS: Consultation['status'][] = ['awaiting_payment', 'expired', 'cancelled'];

/**
 * The doctor's own day, for staff accounts linked to a doctor: who is in the room, who has checked
 * in and in which order, who hasn't come, who was seen, and the day's video calls. The same queue
 * patients follow on their phones; it refreshes by itself.
 */
export function DoctorDayPage() {
  const { get, set } = useListParams();
  const { can } = usePermissions();
  // Staff who may see every appointment (administrators) can open any doctor's day.
  const canPick = can('appointments.view');
  const today = hospitalToday();
  const date = get('date') || today;
  const doctorId = canPick ? orUndefined(get('doctorId')) : undefined;
  // Today is asked for without a date: the same query the sidebar's badge uses.
  const query = useMyDay(date === today ? undefined : date, { doctorId });
  const isToday = date === today;
  const own = useMyDay(undefined, { enabled: canPick && Boolean(doctorId) }).data?.doctor;
  const mine = !doctorId || doctorId === own?.id;

  return (
    <div className="space-y-5">
      <PageHeader
        title={mine && (query.data?.doctor || !canPick) ? 'My patients' : "Doctor's patients"}
        description={`${isToday ? 'Today, ' : ''}${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${
          query.data?.doctor ? ` · ${query.data.doctor.name} · ${query.data.doctor.branch.name}` : ''
        }`}
        actions={
          <div className="filter-bar flex flex-wrap items-center gap-2">
            {canPick && (
              <DoctorChoice
                value={doctorId ?? query.data?.doctor?.id ?? ''}
                onChange={(id) => set({ doctorId: id || undefined })}
              />
            )}
            {!isToday && (
              <Button variant="secondary" onClick={() => set({ date: undefined })}>
                Back to today
              </Button>
            )}
            <DatePicker label="Day" value={date} onChange={(day) => set({ date: day })} />
          </div>
        }
      />
      <QueryState query={query}>
        {({ doctor, board }) =>
          doctor && board ? (
            <Day
              board={board}
              isToday={isToday}
              // The moment of this answer: waiting times move on with every refresh.
              now={query.dataUpdatedAt}
              dimmed={query.isPlaceholderData}
            />
          ) : (
            <NotADoctor canPick={canPick} />
          )
        }
      </QueryState>
    </div>
  );
}

/** Administrators: whose day to show. Only rendered for them, so doctors never load the list. */
function DoctorChoice({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const doctors = useDoctorOptions();
  return <FilterSelect label="Choose a doctor" value={value} onChange={onChange} options={doctors} />;
}

/**
 * No doctor's day to show: an administrator picks a doctor; an account meant to be a doctor's
 * is told how to get linked.
 */
function NotADoctor({ canPick }: { canPick: boolean }) {
  if (canPick) {
    return (
      <EmptyState
        title="Choose a doctor"
        description="Pick a doctor above to see their patients for the day: who is with them, who is waiting and who was seen."
      />
    );
  }
  return (
    <EmptyState
      title="This account isn't linked to a doctor"
      description='Ask an administrator to link it in Doctors → Edit → "Admin panel account". Your patients then appear here.'
    />
  );
}

const SHOW_BOOKED_KEY = 'doctor-day-show-booked';

/** Whether the list of patients who haven't checked in is open: remembered on this device. */
function useShowBooked() {
  const [shown, setShown] = useState(() => localStorage.getItem(SHOW_BOOKED_KEY) === '1');
  const toggle = () => {
    localStorage.setItem(SHOW_BOOKED_KEY, shown ? '0' : '1');
    setShown(!shown);
  };
  return [shown, toggle] as const;
}

function Day({
  board: b,
  isToday,
  now,
  dimmed,
}: {
  board: QueueBoard;
  isToday: boolean;
  now: number;
  dimmed: boolean;
}) {
  const { can, canAny } = usePermissions();
  // A doctor runs their own visits; so does staff who manage every doctor's.
  const canManage = canAny('appointments.manage', 'teleconsult.conduct');
  const callIn = useCallIn();
  const setStatus = useSetAppointmentStatus();
  const reopen = useReopen();
  const [viewing, setViewing] = useState<Appointment | null>(null);
  const calls = useConsultations(
    { doctorId: b.doctor.id, date: b.date, page: 1, limit: 100 },
    { enabled: can('teleconsult.conduct') },
  );
  const video = (calls.data?.items ?? []).filter((c) => !HIDDEN_CALLS.includes(c.status));

  const [showBooked, toggleBooked] = useShowBooked();

  const { serving, waiting, stillIn, expected, seen, missed } = dayGroups(b);
  const next = waiting[0];
  const busy = callIn.isPending || setStatus.isPending || reopen.isPending;
  const callTimes = expectedCalls(waiting, b.slotMinutes, now, serving?.calledAt);
  const error = callIn.error ?? setStatus.error ?? reopen.error;
  /**
   * The visit being finished and who comes next, as they were when the form opened: once it is
   * saved the queue refreshes and neither is in its old place, but the form still has to close,
   * say it is done and call the next patient in.
   */
  const [finishing, setFinishing] = useState<{ visit: Appointment; next?: Appointment } | null>(null);
  /** The visit just marked done, to say so and offer to undo it. */
  const [justDone, setJustDone] = useState<Appointment | null>(null);
  const canUndo = (a: Appointment) => canManage && Boolean(a.undoUntil) && Date.parse(a.undoUntil!) > now;

  const undo = (a: Appointment) => reopen.mutate({ id: a.id }, { onSuccess: () => setJustDone(null) });

  /** Ends the current consultation and, if asked, brings the next patient in with the same tap. */
  const finish = (a: Appointment, then?: Appointment) =>
    setStatus.mutate(
      { id: a.id, status: 'completed' },
      {
        onSuccess: (done) => {
          setJustDone(done);
          if (then) callIn.mutate({ id: then.id });
        },
      },
    );

  return (
    <div className={cn('space-y-5', dimmed && 'opacity-60')}>
      <StatGroup className="grid-cols-2 sm:grid-cols-5 max-sm:[&>*:first-child]:col-span-2">
        <Stat
          label={isToday ? "Today's patients" : 'Patients'}
          value={b.entries.length + video.length}
          note={`${b.entries.length} hospital · ${video.length} video`}
        />
        {/* The one with the doctor is checked in too: counted here, so the tiles add up. */}
        <Stat
          label="Checked in"
          value={waiting.length + (serving ? 1 : 0)}
          note={serving ? `1 with you now · ${waiting.length} waiting` : 'Here, ready for you'}
        />
        <Stat
          label={isToday ? 'Not arrived yet' : 'Booked'}
          value={expected.length}
          note="Booked, not checked in"
        />
        <Stat label="Seen" value={seen.length} note="Hospital visits done" />
        <Stat label="Did not come" value={missed.length} note="Marked by the front desk" />
      </StatGroup>

      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      {justDone && canUndo(justDone) && (
        <Alert
          tone="success"
          action={
            <Button size="sm" variant="secondary" isLoading={reopen.isPending} onClick={() => undo(justDone)}>
              Undo
            </Button>
          }
        >
          {whoFor(justDone)}&apos;s visit is done
          {justDone.hasPrescription ? ', and the prescription is in their app.' : '.'}
          {!justDone.hasPrescription && ' You can still add a prescription from Seen › View.'}
        </Alert>
      )}

      <div className={cn('grid items-start gap-5', isToday && 'lg:grid-cols-[21rem_minmax(0,1fr)]')}>
        {isToday && (
          <div className="space-y-4 lg:sticky lg:top-4">
            <section
              aria-label="With you now"
              className="rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white"
            >
              <p className="flex items-center gap-2 text-xs font-semibold text-brand-100">
                <Stethoscope className="size-4" aria-hidden="true" />
                With you now
              </p>
              {serving ? (
                <>
                  <div className="mt-3 flex items-baseline gap-3">
                    <span className="tabular text-4xl font-bold">#{serving.token}</span>
                    <span className="min-w-0 text-lg leading-tight font-semibold break-words">
                      {whoFor(serving)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-brand-100">{formatTimeOfDay(serving.time)} slot</p>
                  {serving.forMember && (
                    <p className="text-sm text-brand-100">
                      {forMemberLabel(serving.forMember)}, booked by {serving.patient.name}
                    </p>
                  )}
                  <LabTag appointment={serving} className="mt-1 text-brand-100" />
                  {serving.calledAt && (
                    <ConsultationProgress
                      calledAt={serving.calledAt}
                      slotMinutes={b.slotMinutes}
                      now={now}
                      remind={whoFor(serving)}
                    />
                  )}
                  {serving.notes && (
                    <p className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-sm break-words whitespace-pre-wrap">
                      {serving.notes}
                    </p>
                  )}
                  <div className="mt-4 space-y-2">
                    <Button
                      variant="secondary"
                      className="w-full"
                      disabled={busy}
                      onClick={() => setFinishing({ visit: serving, next })}
                    >
                      <ClipboardPen className="size-4" aria-hidden="true" />
                      Prescription &amp; finish
                    </Button>
                    {canManage && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => finish(serving, next)}
                        className={quietAction}
                      >
                        {next ? (
                          <BellRing className="size-4" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                        )}
                        {next ? `Done, call #${next.token} in` : 'Mark done'}
                      </button>
                    )}
                    <div className="flex gap-2">
                      {canManage && next && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => finish(serving)}
                          className={quietAction}
                        >
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                          Done only
                        </button>
                      )}
                      <button type="button" onClick={() => setViewing(serving)} className={quietAction}>
                        <Eye className="size-4" aria-hidden="true" />
                        Details
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-brand-100">
                  {next
                    ? 'Nobody is with you. Call the next patient in when you are ready.'
                    : 'Nobody is with you.'}
                </p>
              )}
            </section>

            <section aria-label="Next patient" className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Next</p>
              {next ? (
                <>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 font-semibold text-slate-900">
                    <Token>{next.token}</Token>
                    <span className="min-w-0 break-words">{whoFor(next)}</span>
                    <PriorityBadge priority={next.priority} />
                  </p>
                  <LabTag appointment={next} className="mt-1.5" />
                  {canManage && !serving && (
                    <Button
                      className="mt-3 w-full"
                      isLoading={busy}
                      onClick={() => callIn.mutate({ id: next.id })}
                    >
                      <BellRing className="size-4" aria-hidden="true" />
                      Call in
                    </Button>
                  )}
                </>
              ) : (
                <p className="mt-1.5 text-sm text-slate-500">
                  {expected.length
                    ? 'No one is waiting. Patients appear here as soon as they check in at the front desk.'
                    : 'No more patients are waiting.'}
                </p>
              )}
            </section>
            <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              About {b.slotMinutes} min per patient. Updates by itself; patients see the same queue on their
              phones.
            </p>
          </div>
        )}

        <div className="min-w-0 space-y-4">
          {isToday && serving && <PatientHistory key={serving.id} visitId={serving.id} />}
          {b.entries.length + video.length === 0 && !calls.isPending && (
            <EmptyState
              title="No patients booked"
              description="Nobody has an appointment with you on this day."
            />
          )}
          {stillIn.length > 0 && (
            <Group icon={Stethoscope} title="Called in earlier, not marked done" count={stillIn.length}>
              {stillIn.map((a) => (
                <PatientRow key={a.id} appointment={a} onView={setViewing}>
                  {canManage && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => finish(a)}>
                      Done
                    </Button>
                  )}
                </PatientRow>
              ))}
            </Group>
          )}
          {/* Nobody waiting while someone is with the doctor: the "Next" card says so already. */}
          {(waiting.length > 0 || (isToday && !serving)) && b.entries.length > 0 && (
            <Group icon={Hourglass} title="Checked in, waiting for you" count={waiting.length} tone="brand">
              {waiting.length === 0 && (
                <p className="px-4 py-3.5 text-sm text-slate-500">No one is waiting right now.</p>
              )}
              {waiting.map((a, i) => (
                <PatientRow
                  key={a.id}
                  appointment={a}
                  onView={setViewing}
                  note={`${i === 0 ? 'Next' : `${i} ahead`}${isToday ? ` · around ${clockTime(callTimes[i]!)}` : ''}`}
                >
                  {canManage && isToday && (
                    <Button
                      size="sm"
                      variant={i === 0 && !serving ? 'primary' : 'secondary'}
                      disabled={busy}
                      onClick={() => {
                        if (
                          !serving ||
                          window.confirm(
                            `${whoFor(serving)} is still with you. Call ${whoFor(a)} in as well?`,
                          )
                        )
                          callIn.mutate({ id: a.id });
                      }}
                    >
                      Call in
                    </Button>
                  )}
                </PatientRow>
              ))}
            </Group>
          )}

          {/* The queue is who has arrived. These are only for a day without a reception. */}
          {isToday && expected.length > 0 && !showBooked && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3">
              <p className="min-w-0 flex-1 basis-60 text-sm text-slate-600">
                <strong className="font-medium text-slate-900">
                  {expected.length} booked, not checked in yet.
                </strong>{' '}
                The reception checks them in when they arrive.
              </p>
              <Button size="sm" variant="secondary" onClick={toggleBooked}>
                No reception? Show them
              </Button>
            </div>
          )}
          {expected.length > 0 && (showBooked || !isToday) && (
            <Group
              icon={Clock}
              title={isToday ? 'Not arrived yet' : 'Booked'}
              count={expected.length}
              action={
                isToday && (
                  <Button size="sm" variant="ghost" onClick={toggleBooked}>
                    Hide
                  </Button>
                )
              }
            >
              {expected.map((a) => {
                const late = isToday ? lateBy(a, now) : 0;
                const actions = canManage && isToday ? appointmentActions(a, new Date(now)) : [];
                const checkIn = actions.find((x) => x.status === 'checked_in');
                const noShow = actions.find((x) => x.status === 'missed');
                return (
                  <PatientRow
                    key={a.id}
                    appointment={a}
                    onView={setViewing}
                    note={late > 0 ? `${spanLabel(late)} late` : undefined}
                    warn={late > 0}
                  >
                    {checkIn && !checkIn.blockedReason && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setStatus.mutate({ id: a.id, status: 'checked_in' })}
                      >
                        Check in
                      </Button>
                    )}
                    {noShow && (
                      <ActionMenu
                        label={`More actions for ${whoFor(a)}`}
                        disabled={busy}
                        items={[
                          {
                            label: 'Check in and call in now',
                            icon: BellRing,
                            blockedReason: serving && `${whoFor(serving)} is still with you`,
                            onSelect: () => callIn.mutate({ id: a.id }),
                          },
                          {
                            label: noShow.label,
                            icon: UserX,
                            blockedReason: noShow.blockedReason,
                            onSelect: () => {
                              if (
                                window.confirm(
                                  `Mark ${whoFor(a)} as “Did not come”? The slot is let go; the booking stays valid for a new time or a walk-in.`,
                                )
                              )
                                setStatus.mutate({ id: a.id, status: 'missed' });
                            },
                          },
                        ]}
                      />
                    )}
                  </PatientRow>
                );
              })}
            </Group>
          )}

          {calls.isError && <Alert tone="error">{getErrorMessage(calls.error)}</Alert>}
          {video.length > 0 && (
            <Group icon={Video} title="Video calls" count={video.length}>
              {[...video]
                .sort((x, y) => Date.parse(x.startsAt) - Date.parse(y.startsAt))
                .map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <Avatar name={c.patient?.name ?? 'Patient'} size="sm" />
                    <div className="min-w-40 flex-1">
                      <p className="text-sm font-medium break-words text-slate-900">{c.patient?.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatTimeOfDay(c.appointment.time)}
                        {c.symptoms && ` · ${c.symptoms.slice(0, 80)}${c.symptoms.length > 80 ? '…' : ''}`}
                      </p>
                    </div>
                    <ConsultationStatusBadge consultation={c} />
                    <Link
                      to={`/admin/consultations/${c.id}`}
                      className={buttonStyles({ size: 'sm', variant: c.canJoin ? 'primary' : 'secondary' })}
                    >
                      {c.canJoin ? 'Join call' : 'Open'}
                    </Link>
                  </li>
                ))}
            </Group>
          )}

          {seen.length > 0 && (
            <Group icon={CalendarCheck} title="Seen" count={seen.length}>
              {seen.map((a) => (
                <PatientRow
                  key={a.id}
                  appointment={a}
                  onView={setViewing}
                  note={a.hasPrescription ? 'Prescription given' : undefined}
                  quiet
                >
                  {canUndo(a) && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => undo(a)}>
                      Undo
                    </Button>
                  )}
                </PatientRow>
              ))}
            </Group>
          )}
          {missed.length > 0 && (
            <Group icon={UserX} title="Did not come" count={missed.length}>
              {missed.map((a) => (
                <PatientRow key={a.id} appointment={a} onView={setViewing} quiet />
              ))}
            </Group>
          )}
        </div>
      </div>
      {finishing && (
        <FinishVisitDialog
          appointment={finishing.visit}
          next={finishing.next}
          onClose={() => setFinishing(null)}
          onFinished={(visit, callNext) => {
            setFinishing(null);
            setJustDone(visit.appointment);
            if (callNext && finishing.next) callIn.mutate({ id: finishing.next.id });
          }}
        />
      )}
      <AppointmentDetailsModal appointment={viewing} onClose={() => setViewing(null)} withHistory />
    </div>
  );
}

const Token = ({ children }: { children: ReactNode }) => (
  <span className="tabular inline-flex h-7 min-w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-1.5 font-mono text-xs font-semibold text-slate-700">
    #{children}
  </span>
);

function Group({
  icon: Icon,
  title,
  count,
  tone,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count: number;
  tone?: 'brand';
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        'overflow-hidden rounded-xl border bg-white',
        tone === 'brand' ? 'border-brand-200' : 'border-slate-200',
      )}
    >
      <h2
        className={cn(
          'flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold text-slate-900',
          tone === 'brand' ? 'border-brand-100 bg-brand-50' : 'border-slate-100 bg-slate-50',
        )}
      >
        <Icon
          className={cn('size-4', tone === 'brand' ? 'text-brand-700' : 'text-slate-500')}
          aria-hidden="true"
        />
        {title}
        <span className="tabular font-normal text-slate-500">({count})</span>
        {action && <span className="-my-1 ml-auto font-normal">{action}</span>}
      </h2>
      <ul className="divide-y divide-slate-100">{children}</ul>
    </section>
  );
}

function PatientRow({
  appointment: a,
  note,
  warn,
  quiet,
  onView,
  children,
}: {
  appointment: Appointment;
  /** Their place in the queue, or how late they are. */
  note?: string;
  warn?: boolean;
  quiet?: boolean;
  onView: (a: Appointment) => void;
  children?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <Token>{a.token}</Token>
      <div className="min-w-40 flex-1">
        <p className={cn('text-sm font-medium break-words', quiet ? 'text-slate-600' : 'text-slate-900')}>
          {whoFor(a)}
          <PriorityBadge priority={a.priority} />
        </p>
        <p className="text-xs text-slate-500">
          {a.missedSlotAt ? `Arrived ${formatTimeOfDay(a.time)}` : formatTimeOfDay(a.time)}
          {a.forMember && ` · booked by ${a.patient.name}`}
          {a.notes && ` · ${a.notes.slice(0, 80)}${a.notes.length > 80 ? '…' : ''}`}
        </p>
        <LabTag appointment={a} className="mt-0.5" />
      </div>
      {note && (
        <span
          className={cn('text-xs font-medium whitespace-nowrap', warn ? 'text-amber-700' : 'text-brand-700')}
        >
          {note}
        </span>
      )}
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          aria-label={`View ${whoFor(a)}'s appointment`}
          onClick={() => onView(a)}
        >
          <Eye className="size-4" aria-hidden="true" />
          View
        </Button>
        {children}
      </div>
    </li>
  );
}
