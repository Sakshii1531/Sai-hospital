import {
  Award,
  Building2,
  CalendarCheck,
  Check,
  GraduationCap,
  Stethoscope,
  UserRound,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { EmptyState } from '@/components/feedback';
import { Alert, Avatar, Button, PageHeader, Spinner, StickyActionBar } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { addTestsPath } from '@/features/combined-booking';
import { ForWhomPicker } from '@/features/family';
import { consultationPrice, useActiveMembership } from '@/features/memberships';
import { toApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import { mediaUrl } from '@/lib/media';

import { useBookAppointment } from '../api';
import { DateStrip, SlotGrid } from '../components/SlotPicker';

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

function Step({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        <Icon className="size-[18px] text-brand-600" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Square selectable tiles (not pills). A string value picks one; an array value lets the patient
 * tick several (onChange then gets the tile clicked, to toggle it).
 */
function OptionTiles({
  options,
  value,
  onChange,
  icon: Icon,
}: {
  options: Array<{ value: string; label: string }>;
  value: string | string[];
  onChange: (value: string) => void;
  icon: LucideIcon;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {options.map((o) => {
        const selected = Array.isArray(value) ? value.includes(o.value) : o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors',
              selected
                ? 'border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600'
                : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
            )}
          >
            <Icon
              className={cn('size-4 shrink-0', selected ? 'text-brand-600' : 'text-slate-400')}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 leading-snug">{o.label}</span>
            {selected && <Check className="size-4 shrink-0 text-brand-600" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

export function BookAppointmentPage() {
  const navigate = useNavigate();
  const branches = useBranchOptions();
  const departments = useDepartmentOptions();
  // "Book visit" on the website opens this page with the doctor already chosen.
  const [search] = useSearchParams();
  const [picked, setPicked] = useState({
    branchId: search.get('branchId') ?? '',
    /** One or more specialities; doctors from any of them are listed. */
    departmentIds: search.get('departmentId') ? [search.get('departmentId')!] : ([] as string[]),
    doctorId: search.get('doctorId') ?? '',
    date: hospitalToday(),
    time: '',
    /** "" = the signed-in patient; otherwise one of their family members. */
    familyMemberId: '',
  });
  const pick = (next: Partial<typeof picked>) => setPicked((p) => ({ ...p, ...next }));

  // A single branch needs no choice.
  const branchId = picked.branchId || (branches.length === 1 ? branches[0]!.value : '');
  const doctors = useDoctors(
    { page: 1, limit: 50, isActive: 'true', branchId, departmentIds: picked.departmentIds.join(',') },
    { enabled: Boolean(branchId && picked.departmentIds.length) },
  );
  const doctor = doctors.data?.items.find((d) => d.id === picked.doctorId);
  const book = useBookAppointment();
  const membership = useActiveMembership();
  // Membership benefits are the account holder's: family members' visits are full price.
  const price =
    doctor &&
    (picked.familyMemberId
      ? { fee: doctor.consultationFee, note: undefined }
      : consultationPrice(doctor.consultationFee, membership));
  const step = !picked.departmentIds.length || !branchId ? 0 : !doctor ? 1 : 2;
  const toggleSpeciality = (id: string) => {
    const removing = picked.departmentIds.includes(id);
    pick({
      departmentIds: removing ? picked.departmentIds.filter((d) => d !== id) : [...picked.departmentIds, id],
      // Unticking the chosen doctor's speciality drops the doctor (and the time picked with them).
      ...(removing && doctor?.department.id === id && { doctorId: '', time: '' }),
    });
  };

  const confirm = () =>
    book.mutate(
      {
        doctorId: picked.doctorId,
        date: picked.date,
        time: picked.time,
        ...(picked.familyMemberId && { familyMemberId: picked.familyMemberId }),
      },
      {
        // Next: "Would you also like lab tests?", then the bill.
        onSuccess: (appointment) => navigate(addTestsPath(appointment.id), { replace: true }),
      },
    );

  return (
    <div className="space-y-4 pb-24 lg:space-y-5 lg:pb-0">
      <PageHeader
        title="Book appointment"
        description="Choose a speciality, a doctor and a time that suits you."
      />
      <Link
        to="/video-consult/book"
        className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4 transition-colors hover:border-brand-400"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-600 ring-1 ring-brand-200">
          <Video className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold text-slate-900">Online video consultation</span>
          <span className="block text-sm text-slate-600">See a doctor from home over a video call. Pay online to confirm.</span>
        </span>
      </Link>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <ForWhomPicker
          value={picked.familyMemberId}
          onChange={(familyMemberId) => pick({ familyMemberId })}
        />
      </div>
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Stepper step={step} />
      </div>

      {branches.length > 1 && (
        <Step icon={Building2} title="Branch">
          <OptionTiles
            icon={Building2}
            options={branches}
            value={picked.branchId}
            onChange={(id) => pick({ branchId: id, doctorId: '', time: '' })}
          />
        </Step>
      )}

      <Step icon={Stethoscope} title="Speciality">
        {departments.length > 1 && (
          <p className="-mt-1 text-sm text-slate-500">
            Choose one or more{picked.departmentIds.length > 1 && ` · ${picked.departmentIds.length} selected`}
          </p>
        )}
        {departments.length ? (
          <OptionTiles
            icon={Stethoscope}
            options={departments}
            value={picked.departmentIds}
            onChange={toggleSpeciality}
          />
        ) : (
          <p className="text-sm text-slate-500">No specialities are open for booking yet.</p>
        )}
      </Step>

      {branchId && picked.departmentIds.length > 0 && (
        <Step icon={UserRound} title="Doctor">
          {doctors.isPending ? (
            <Spinner className="size-5 text-brand-600" />
          ) : doctors.data?.items.length ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {doctors.data.items.map((d) => {
                const selected = d.id === picked.doctorId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => pick({ doctorId: d.id, time: '' })}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border bg-white p-3.5 text-left transition-colors',
                      selected
                        ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600'
                        : 'border-slate-200 hover:border-brand-300',
                    )}
                  >
                    <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{d.name}</p>
                      <p className="truncate text-sm text-slate-600">
                        {d.department.name}
                        {d.specialization && ` · ${d.specialization}`}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="size-3.5" aria-hidden="true" />
                          {d.qualification}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Award className="size-3.5" aria-hidden="true" />
                          {d.experienceYears} yrs experience
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-slate-900">{formatCurrency(d.consultationFee)}</p>
                      <p className="text-[11px] text-slate-500">per visit</p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState title="No doctors available" description="Try other specialities or another branch." />
          )}
        </Step>
      )}

      {doctor && (
        <Step icon={CalendarCheck} title="Date & time">
          <DateStrip value={picked.date} onChange={(date) => pick({ date, time: '' })} />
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
                {formatTimeOfDay(picked.time)}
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
    </div>
  );
}
