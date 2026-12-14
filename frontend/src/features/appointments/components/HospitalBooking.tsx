import { CalendarCheck, Check, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { EmptyState } from '@/components/feedback';
import { Alert, Button, Spinner, StickyActionBar } from '@/components/ui';
import { BranchBar, useBranchSelection, useSelectedBranch } from '@/features/branches';
import { useDoctors } from '@/features/doctors';
import { addTestsPath } from '@/features/combined-booking';
import { toApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import { useBookAppointment } from '../api';
import { BookingStep as Step, DoctorOptions, SpecialityStep } from './BookingParts';
import { useBookingPrice } from '../booking-price';
import { bookableDate } from '../booking-window';
import { DateStrip, SlotGrid } from './SlotPicker';

const STEPS = ['Speciality', 'Doctor', 'Date & time'];

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Booking steps">
      {STEPS.map((label, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <li
            key={label}
            className="flex flex-1 items-center gap-2"
            aria-current={current ? 'step' : undefined}
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                done && 'bg-brand-600 text-white',
                current && 'bg-brand-50 text-brand-700 ring-2 ring-brand-600',
                !done && !current && 'bg-slate-100 text-slate-400',
              )}
            >
              {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
            </span>
            <span
              className={cn(
                'hidden text-sm sm:inline',
                current ? 'font-medium text-slate-900' : 'text-slate-500',
              )}
            >
              {label}
            </span>
            {i < STEPS.length - 1 && (
              <span
                className={cn('h-px flex-1', done ? 'bg-brand-600' : 'bg-slate-200')}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Book a visit to the hospital: specialities → doctor → slot, at the nearest branch.
 * The patient isn't asked for a branch, but can change it.
 * `familyMemberId`: "" = the signed-in patient; otherwise one of their family members.
 */
export function HospitalBooking({ familyMemberId }: { familyMemberId: string }) {
  const navigate = useNavigate();
  const selection = useSelectedBranch();
  // "Book visit" on the website opens this page with the doctor already chosen.
  const [search] = useSearchParams();
  const [picked, setPicked] = useState({
    /** Set with the doctor, so the branch can't move under a choice (the location may arrive late). */
    branchId: search.get('branchId') ?? '',
    /** One or more specialities; doctors from any of them are listed. */
    departmentIds: search.get('departmentId') ? [search.get('departmentId')!] : ([] as string[]),
    doctorId: search.get('doctorId') ?? '',
    // A follow-up link brings the day the doctor advised.
    date: bookableDate(search.get('date')),
    time: '',
  });
  const pick = (next: Partial<typeof picked>) => setPicked((p) => ({ ...p, ...next }));

  // The patient switched branch (here or in the website's header): doctors of the old one go.
  const branchPicks = useBranchSelection((s) => s.picks);
  const [seenPicks, setSeenPicks] = useState(branchPicks);
  if (seenPicks !== branchPicks) {
    setSeenPicks(branchPicks);
    if (picked.branchId !== selection.branchId) pick({ branchId: '', doctorId: '', time: '' });
  }

  const branchId = picked.branchId || selection.branchId;
  const doctors = useDoctors(
    { page: 1, limit: 50, isActive: 'true', branchId, departmentIds: picked.departmentIds.join(',') },
    { enabled: Boolean(branchId && picked.departmentIds.length) },
  );
  const doctor = doctors.data?.items.find((d) => d.id === picked.doctorId);
  const book = useBookAppointment();
  const price = useBookingPrice(doctor, picked.date, familyMemberId);
  const step = !picked.departmentIds.length || !branchId ? 0 : !doctor ? 1 : 2;
  const toggleSpeciality = (id: string) => {
    const removing = picked.departmentIds.includes(id);
    pick({
      departmentIds: removing ? picked.departmentIds.filter((d) => d !== id) : [...picked.departmentIds, id],
      // Unticking the chosen doctor's speciality drops the doctor (and the time picked with them).
      ...(removing && doctor?.department.id === id && { doctorId: '', branchId: '', time: '' }),
    });
  };

  const confirm = () =>
    book.mutate(
      {
        doctorId: picked.doctorId,
        date: picked.date,
        time: picked.time,
        ...(familyMemberId && { familyMemberId }),
      },
      {
        // Next: "Would you also like lab tests?", then the bill.
        onSuccess: (appointment) => navigate(addTestsPath(appointment.id), { replace: true }),
      },
    );

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Stepper step={step} />
      </div>

      <BranchBar
        selection={selection}
        branchId={branchId}
        className="px-1"
      />

      <SpecialityStep value={picked.departmentIds} onToggle={toggleSpeciality} />

      {branchId && picked.departmentIds.length > 0 && (
        <Step icon={UserRound} title="Doctor">
          {doctors.isPending ? (
            <Spinner className="size-5 text-brand-600" />
          ) : doctors.data?.items.length ? (
            <DoctorOptions
              doctors={doctors.data.items}
              value={picked.doctorId}
              onChange={(doctorId) => pick({ doctorId, branchId, time: '' })}
              feeNote="per visit"
            />
          ) : (
            <EmptyState title="No doctors available" description="Try other specialities, or change the branch above." />
          )}
        </Step>
      )}

      {doctor && (
        <Step icon={CalendarCheck} title="Date & time">
          <DateStrip value={picked.date} onChange={(date) => pick({ date, time: '' })} />
          {price?.hint && <p className="text-sm text-amber-800">{price.hint}</p>}
          <div className="pt-2">
            <SlotGrid
              doctorId={doctor.id}
              date={picked.date}
              value={picked.time}
              onChange={(time) => pick({ time })}
            />
          </div>
        </Step>
      )}

      {book.isError && <Alert tone="error">{toApiError(book.error).message}</Alert>}

      <StickyActionBar>
        <div className="min-w-0 flex-1">
          {doctor && picked.time ? (
            <>
              <p className="truncate text-xs text-slate-500">
                {doctor.name} ·{' '}
                {formatDate(picked.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                {formatTimeOfDay(picked.time)} · {doctor.slotMinutes} min
              </p>
              <p className="flex flex-wrap items-baseline gap-x-2 font-semibold text-slate-900">
                {price && price.fee === 0 ? 'Free' : formatCurrency(price?.fee ?? 0)}
                {price?.note && <span className="text-xs font-medium text-brand-700">{price.note}</span>}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              {doctor ? 'Pick a time slot' : 'Pick a doctor to continue'}
            </p>
          )}
        </div>
        <Button disabled={!doctor || !picked.time} isLoading={book.isPending} onClick={confirm}>
          Confirm booking
        </Button>
      </StickyActionBar>
    </>
  );
}
