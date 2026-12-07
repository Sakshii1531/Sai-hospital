import { CalendarClock, CalendarPlus, CalendarX2, History } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';

import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader } from '@/components/ui';
import { PayOnlineButton } from '@/features/payments';
import { useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import type { Appointment } from '@/types/api';

import { useCancelAppointment, useMyAppointments } from '../api';
import { AppointmentCard } from '../components/AppointmentCard';
import { RescheduleModal } from '../components/RescheduleModal';

const TABS = [
  { value: 'upcoming', label: 'Upcoming', icon: CalendarPlus },
  { value: 'past', label: 'Past', icon: History },
] as const;

export function MyAppointmentsPage() {
  const { page, get, set } = useListParams();
  const scope = get('scope') === 'past' ? 'past' : 'upcoming';
  const query = useMyAppointments({ page, limit: 10, scope });
  const cancel = useCancelAppointment();
  const justBooked = (useLocation().state as { booked?: boolean } | null)?.booked;
  const [moving, setMoving] = useState<Appointment | null>(null);
  const [moved, setMoved] = useState<Appointment | null>(null);

  const onCancel = (id: string) => {
    if (window.confirm('Cancel this appointment? The slot will be released for other patients.'))
      cancel.mutate({ id });
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="My appointments"
        description="Your visits, tokens and payments."

        actions={
          <Link to="/book-appointment" className={cn(buttonStyles(), 'hidden sm:inline-flex')}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book new
          </Link>
        }
      />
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

      <div
        role="tablist"
        aria-label="Appointments"
        className="grid grid-cols-2 rounded-lg bg-slate-200/60 p-1 sm:inline-grid sm:w-72"
      >
        {TABS.map((tab) => (
          <button
            key={tab.value}
            role="tab"
            type="button"
            aria-selected={scope === tab.value}
            onClick={() => set({ scope: tab.value === 'upcoming' ? undefined : tab.value })}
            className={cn(
              'flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
              scope === tab.value
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            <tab.icon className="size-4" aria-hidden="true" />
            {tab.label}
          </button>
        ))}
      </div>

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <CalendarX2 className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-slate-800">
              {scope === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'}
            </p>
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
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {items.map((a) => (
                <AppointmentCard
                  key={a.id}
                  appointment={a}
                  actions={
                    scope === 'upcoming' &&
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
                    )
                  }
                />
              ))}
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
    </div>
  );
}
