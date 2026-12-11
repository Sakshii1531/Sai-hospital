import { CalendarCheck, ClipboardList, Stethoscope, UserRound, Video } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { EmptyState, PageLoader } from '@/components/feedback';
import { Alert, Avatar, Button, PageHeader, SelectField, Spinner, StickyActionBar, TextAreaField } from '@/components/ui';
import { DateStrip, SlotGrid } from '@/features/appointments';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { ForWhomPicker } from '@/features/family';
import { consultationPrice, useActiveMembership } from '@/features/memberships';
import { toApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import { mediaUrl } from '@/lib/media';

import { useBookConsultation, useTeleconsultSettings } from '../api';

function Step({ icon: Icon, title, children }: { icon: typeof Video; title: string; children: ReactNode }) {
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
 * Book an online video consultation: branch → department → a doctor who consults by video → a
 * slot → symptoms. Booking holds the slot; the consultation page then takes the documents and the
 * payment that confirms it.
 */
export function BookVideoConsultPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const settings = useTeleconsultSettings();
  const branches = useBranchOptions();
  const departments = useDepartmentOptions();
  const [picked, setPicked] = useState({
    branchId: search.get('branchId') ?? '',
    departmentId: search.get('departmentId') ?? '',
    doctorId: search.get('doctorId') ?? '',
    date: hospitalToday(),
    time: '',
    familyMemberId: '',
  });
  const [symptoms, setSymptoms] = useState('');
  const [concerns, setConcerns] = useState('');
  const pick = (next: Partial<typeof picked>) => setPicked((p) => ({ ...p, ...next }));

  const branchId = picked.branchId || (branches.length === 1 ? branches[0]!.value : '');
  const doctors = useDoctors(
    { page: 1, limit: 50, isActive: 'true', offersVideo: 'true', branchId, departmentIds: picked.departmentId },
    { enabled: Boolean(branchId && picked.departmentId) },
  );
  const doctor = doctors.data?.items.find((d) => d.id === picked.doctorId);
  const membership = useActiveMembership();
  const book = useBookConsultation();
  const price =
    doctor &&
    (picked.familyMemberId ? { fee: doctor.consultationFee, note: undefined } : consultationPrice(doctor.consultationFee, membership));
  const symptomsOk = symptoms.trim().length >= 3;

  if (settings.isPending) return <PageLoader />;
  if (settings.data && !settings.data.enabled)
    return (
      <div className="space-y-4">
        <PageHeader title="Video consultation" />
        <EmptyState
          title="Online consultations are not available right now"
          description="Please book a visit to the hospital instead, or try again later."
        />
      </div>
    );

  const confirm = () =>
    book.mutate(
      {
        doctorId: picked.doctorId,
        date: picked.date,
        time: picked.time,
        symptoms: symptoms.trim(),
        ...(concerns.trim() && { concerns: concerns.trim() }),
        ...(picked.familyMemberId && { familyMemberId: picked.familyMemberId }),
      },
      { onSuccess: (c) => navigate(`/my-consultations/${c.id}`, { replace: true, state: { booked: true } }) },
    );

  return (
    <div className="space-y-4 pb-24 lg:space-y-5 lg:pb-0">
      <PageHeader
        title="Online video consultation"
        description="See a doctor from home over a secure video call."
      />
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <ForWhomPicker value={picked.familyMemberId} onChange={(familyMemberId) => pick({ familyMemberId })} noun="consultation" />
      </div>

      <Step icon={Stethoscope} title="Branch & speciality">
        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length > 1 && (
            <SelectField
              label="Branch"
              placeholder="Choose a branch"
              options={branches}
              value={picked.branchId}
              onChange={(e) => pick({ branchId: e.target.value, doctorId: '', time: '' })}
            />
          )}
          <SelectField
            label="Department"
            placeholder="Choose a department"
            options={departments}
            value={picked.departmentId}
            onChange={(e) => pick({ departmentId: e.target.value, doctorId: '', time: '' })}
          />
        </div>
      </Step>

      {branchId && picked.departmentId && (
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
                      selected ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600' : 'border-slate-200 hover:border-brand-300',
                    )}
                  >
                    <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{d.name}</p>
                      <p className="truncate text-sm text-slate-600">
                        {d.qualification}
                        {d.specialization && ` · ${d.specialization}`}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">{d.experienceYears} yrs experience</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-slate-900">{formatCurrency(d.consultationFee)}</p>
                      <p className="text-[11px] text-slate-500">per consultation</p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No doctor offers video consultations here"
              description="Try another department or branch, or book a hospital visit."
            />
          )}
        </Step>
      )}

      {doctor && (
        <Step icon={CalendarCheck} title="Date & time">
          <DateStrip value={picked.date} onChange={(date) => pick({ date, time: '' })} />
          <div className="pt-2">
            <SlotGrid doctorId={doctor.id} date={picked.date} value={picked.time} onChange={(time) => pick({ time })} />
          </div>
        </Step>
      )}

      {doctor && picked.time && (
        <Step icon={ClipboardList} title="Tell the doctor about it">
          <TextAreaField
            label="Symptoms"
            rows={3}
            maxLength={2000}
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            placeholder="Fever and sore throat for 3 days…"
            error={symptoms && !symptomsOk ? 'Describe your symptoms' : undefined}
          />
          <TextAreaField
            label="Other concerns (optional)"
            rows={2}
            maxLength={2000}
            value={concerns}
            onChange={(e) => setConcerns(e.target.value)}
            hint="Medicines you take, allergies, earlier illnesses…"
          />
          <p className="text-xs text-slate-500">
            You can upload previous prescriptions or reports on the next screen.
          </p>
        </Step>
      )}

      {book.isError && <Alert tone="error">{toApiError(book.error).message}</Alert>}

      <StickyActionBar>
        <div className="min-w-0 flex-1">
          {doctor && picked.time ? (
            <>
              <p className="truncate text-xs text-slate-500">
                {doctor.name} · {formatDate(picked.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                {formatTimeOfDay(picked.time)}
              </p>
              <p className="flex flex-wrap items-baseline gap-x-2 font-semibold text-slate-900">
                {price && price.fee === 0 ? 'Free' : formatCurrency(price?.fee ?? 0)}
                {price?.note && <span className="text-xs font-medium text-brand-700">{price.note}</span>}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">{doctor ? 'Pick a time slot' : 'Pick a doctor to continue'}</p>
          )}
        </div>
        <Button disabled={!doctor || !picked.time || !symptomsOk} isLoading={book.isPending} onClick={confirm}>
          <Video className="size-4" aria-hidden="true" />
          Continue
        </Button>
      </StickyActionBar>
    </div>
  );
}
