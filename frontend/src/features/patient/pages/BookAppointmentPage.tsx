import { CircleCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { ErrorState, QueryState } from '@/components/feedback';
import { Avatar, Button, buttonStyles, Card, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTime } from '@/lib/format';

import { useBookAppointment, useDepartments, useDoctors, useSlots } from '../hooks/use-patient';

const nextDays = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  });

const chip = (selected: boolean) =>
  cn(
    'rounded-full border px-4 py-2 text-sm font-semibold transition-colors',
    selected
      ? 'border-brand-600 bg-brand-600 text-white'
      : 'border-slate-300 bg-white text-slate-700 hover:border-brand-300',
  );

export function BookAppointmentPage() {
  const days = useMemo(() => nextDays(7), []);
  const [department, setDepartment] = useState<string | null>(null);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [day, setDay] = useState<string>(days[0]!);
  const [slot, setSlot] = useState<string | null>(null);

  const departments = useDepartments();
  const doctors = useDoctors(department);
  const slots = useSlots(doctorId, day);
  const booking = useBookAppointment();

  const doctor = doctors.data?.find((d) => d.id === doctorId);

  if (booking.isSuccess && doctor && slot) {
    return (
      <Card className="mx-auto max-w-md space-y-4 text-center">
        <CircleCheck className="mx-auto size-12 text-green-600" aria-hidden="true" />
        <h1 className="text-xl font-bold">Appointment booked</h1>
        <p className="text-slate-600">
          {doctor.name} · {formatDate(slot, { weekday: 'long', day: 'numeric', month: 'long' })} at{' '}
          {formatTime(slot)}
          <br />
          Your token number is <strong>{booking.data.token}</strong>.
        </p>
        <Link to="/" className={buttonStyles()}>
          Back to dashboard
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6 pb-28 lg:pb-0">
      <h1 className="text-2xl font-bold">Book appointment</h1>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-600">1. Department</h2>
        <QueryState query={departments} loading={<Spinner className="text-brand-600" />}>
          {(list) => (
            <div className="flex flex-wrap gap-2">
              {list.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={department === name}
                  className={chip(department === name)}
                  onClick={() => {
                    setDepartment(name);
                    setDoctorId(null);
                    setSlot(null);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </QueryState>
      </section>

      {department && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-600">2. Doctor</h2>
          <QueryState query={doctors} loading={<Spinner className="text-brand-600" />}>
            {(list) => (
              <div className="grid gap-3 md:grid-cols-2">
                {list.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={doctorId === d.id}
                    onClick={() => {
                      setDoctorId(d.id);
                      setSlot(null);
                    }}
                    className={cn(
                      'flex items-center gap-3 rounded-2xl border-2 bg-white p-4 text-left',
                      doctorId === d.id ? 'border-brand-600' : 'border-transparent hover:border-brand-200',
                    )}
                  >
                    <Avatar name={d.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{d.name}</span>
                      <span className="block text-xs text-slate-600">
                        {d.qualification} · {d.experienceYears} yrs
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-bold">{formatCurrency(d.fee)}</span>
                      <span className="block text-xs text-slate-600">fee</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </QueryState>
        </section>
      )}

      {doctorId && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-600">3. Date &amp; time</h2>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {days.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={day === d}
                onClick={() => {
                  setDay(d);
                  setSlot(null);
                }}
                className={cn(
                  'flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl',
                  day === d ? 'bg-brand-600 text-white' : 'bg-white text-slate-900 hover:bg-brand-50',
                )}
              >
                <span className="text-xs font-medium">{formatDate(d, { weekday: 'short' })}</span>
                <span className="text-lg font-bold">{formatDate(d, { day: 'numeric' })}</span>
              </button>
            ))}
          </div>
          <QueryState query={slots} loading={<Spinner className="text-brand-600" />}>
            {(list) => (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {list.map((s) => (
                  <button
                    key={s.startsAt}
                    type="button"
                    disabled={!s.available}
                    aria-pressed={slot === s.startsAt}
                    onClick={() => setSlot(s.startsAt)}
                    className={cn(
                      'h-11 rounded-xl border text-sm font-semibold',
                      !s.available &&
                        'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 line-through',
                      s.available && slot === s.startsAt && 'border-brand-600 bg-brand-600 text-white',
                      s.available &&
                        slot !== s.startsAt &&
                        'border-slate-300 bg-white text-slate-700 hover:border-brand-300',
                    )}
                  >
                    {formatTime(s.startsAt)}
                  </button>
                ))}
              </div>
            )}
          </QueryState>
        </section>
      )}

      {booking.isError && <ErrorState error={booking.error} title="Booking failed" />}

      <div className="fixed inset-x-0 bottom-14 z-10 flex items-center gap-4 border-t border-slate-200 bg-white px-4 py-3 lg:static lg:rounded-2xl lg:border">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-600">
            {slot
              ? `${formatDate(slot, { weekday: 'short', day: 'numeric', month: 'short' })} · ${formatTime(slot)}`
              : 'Pick a doctor and a time'}
          </p>
          <p className="truncate font-bold">{doctor?.name ?? '—'}</p>
        </div>
        <Button
          size="lg"
          disabled={!doctorId || !slot}
          isLoading={booking.isPending}
          onClick={() => doctorId && slot && booking.mutate({ doctorId, startsAt: slot })}
        >
          Confirm booking
        </Button>
      </div>
    </div>
  );
}
