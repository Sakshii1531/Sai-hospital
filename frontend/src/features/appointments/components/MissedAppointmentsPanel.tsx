import { Ban, CalendarClock, Eye, Mail, PhoneCall, PhoneOutgoing, UserRound } from 'lucide-react';

import { ActionMenu, Alert, Badge, Button, Tooltip } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment } from '@/types/api';

import { useFollowUp, useMissedAppointments, useSetAppointmentStatus } from '../api';

const whoFor = (a: Appointment) => a.forMember?.name ?? a.patient.name;
const shortDay = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Front desk: patients who missed their slot (not checked in within the grace minutes) and can
 * still use the booking, for the days set in Settings. Call them, then mark them called; give
 * them a new time, or check them in when they walk in (they join today's live queue). Shows
 * nothing when there is nobody to call.
 */
export function MissedAppointmentsPanel({
  branchId,
  onView,
  onReschedule,
}: {
  branchId?: string;
  /** Adds a "View" button that opens the appointment's details. */
  onView?: (appointment: Appointment) => void;
  /** Adds "Pick a new time" to the menu. */
  onReschedule?: (appointment: Appointment) => void;
}) {
  const { can } = usePermissions();
  const canManage = can('appointments.manage');
  const missed = useMissedAppointments(branchId ? { branchId } : {});
  const followUp = useFollowUp();
  const setStatus = useSetAppointmentStatus();
  const error = followUp.error ?? setStatus.error;
  const data = missed.data;
  if (!data || data.total === 0) return null;
  const today = hospitalToday();

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <PhoneCall className="size-4 text-amber-700" aria-hidden="true" />
          Missed appointments to call ({data.total})
        </h2>
        <p className="text-xs text-slate-600">
          {data.validityDays === 0
            ? 'Bookings are valid on the appointment day only.'
            : `Bookings stay valid ${data.validityDays} day${data.validityDays === 1 ? '' : 's'} after the appointment.`}
        </p>
      </div>
      {error && (
        <div className="px-4 pt-3">
          <Alert tone="error">{getErrorMessage(error)}</Alert>
        </div>
      )}
      {/* One grid for the whole list (each row a subgrid), so every column lines up down the rows. */}
      <ul className="divide-y divide-amber-100 xl:grid xl:grid-cols-[minmax(0,1fr)_auto_auto_auto] xl:gap-x-5 2xl:gap-x-8">
        {data.items.map((a) => {
          const phone = a.patient.phone;
          const busy =
            (followUp.isPending && followUp.variables.id === a.id) ||
            (setStatus.isPending && setStatus.variables.id === a.id);
          return (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 xl:col-span-full xl:grid xl:grid-cols-subgrid"
            >
              <div className="w-full min-w-0 xl:w-auto">
                <p className="truncate text-sm font-medium text-slate-900">{whoFor(a)}</p>
                <p className="text-xs text-slate-500">
                  Missed {formatTimeOfDay(a.time)}, {shortDay(a.date)} · {a.doctor.name}
                </p>
                {a.forMember && (
                  <p className="flex items-center gap-1 text-xs text-slate-500">
                    <UserRound className="size-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">booked by {a.patient.name}</span>
                  </p>
                )}
              </div>

              <div className="min-w-0 text-[13px] xl:max-w-48 2xl:max-w-60">
                {phone ? (
                  <a
                    href={`tel:${phone.replace(/[\s-]/g, '')}`}
                    className="flex items-center gap-2 font-medium whitespace-nowrap text-brand-700 hover:underline"
                  >
                    <PhoneOutgoing className="size-4 shrink-0" aria-hidden="true" />
                    {phone}
                  </a>
                ) : a.patient.email ? (
                  <a
                    href={`mailto:${a.patient.email}`}
                    title={a.patient.email}
                    className="flex items-center gap-2 text-slate-600 hover:underline"
                  >
                    <Mail className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate">{a.patient.email}</span>
                  </a>
                ) : (
                  <span className="text-slate-500">No phone on file</span>
                )}
              </div>

              {/* Always there, even when empty: the next column must not slide into its place. */}
              <div className="whitespace-nowrap">
                {a.checkInUntil && (
                  <Badge tone="warning">
                    {a.checkInUntil === today
                      ? 'Valid until today'
                      : `Valid until ${shortDay(a.checkInUntil)}`}
                  </Badge>
                )}
              </div>

              <div className="flex w-full items-center gap-1.5 whitespace-nowrap xl:w-auto xl:justify-end">
                {onView && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`View ${whoFor(a)}'s appointment`}
                    onClick={() => onView(a)}
                  >
                    <Eye className="size-4" aria-hidden="true" />
                    View
                  </Button>
                )}
                {canManage && (
                  <>
                    <Tooltip content="You called the patient. Takes them off this list; the booking stays valid.">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => followUp.mutate({ id: a.id })}
                      >
                        Mark called
                      </Button>
                    </Tooltip>
                    <Tooltip content="The patient has walked in. Checks them in: they join today's live queue now, and nobody else's time changes.">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => setStatus.mutate({ id: a.id, status: 'checked_in' })}
                      >
                        Check in
                      </Button>
                    </Tooltip>
                    <ActionMenu
                      label={`More actions for ${whoFor(a)}`}
                      disabled={busy}
                      items={[
                        ...(onReschedule
                          ? [
                              {
                                label: 'Pick a new time',
                                icon: CalendarClock,
                                onSelect: () => onReschedule(a),
                              },
                            ]
                          : []),
                        {
                          label: 'Cancel booking',
                          icon: Ban,
                          danger: true,
                          onSelect: () => {
                            if (
                              window.confirm(
                                `Cancel ${whoFor(a)}'s booking? It can then no longer be used for a new time or a walk-in.`,
                              )
                            )
                              setStatus.mutate({ id: a.id, status: 'cancelled' });
                          },
                        },
                      ]}
                    />
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
