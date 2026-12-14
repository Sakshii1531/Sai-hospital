import { CalendarCheck, ClipboardList, UserRound, Video } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { EmptyState, PageLoader, QueryState } from '@/components/feedback';
import { Alert, Button, StickyActionBar, TextAreaField } from '@/components/ui';
import {
  bookableDate,
  BookingStep as Step,
  DateStrip,
  DoctorOptions,
  SlotGrid,
  SpecialityStep,
  useBookingPrice,
} from '@/features/appointments';
import { useDoctors } from '@/features/doctors';
import { toApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import { useBookConsultation, useTeleconsultSettings } from '../api';
import { draftFromState } from '../status';

/**
 * Book an online video consultation: speciality (optional) → any doctor who consults by video,
 * whatever their branch (it makes no difference on a call) → a slot → symptoms. Booking holds the
 * slot; the consultation page then takes the documents and the payment that confirms it.
 */
export function VideoBooking({ familyMemberId }: { familyMemberId: string }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  // "Select another slot" after the time to pay ran out: the same details, a new time.
  const draft = draftFromState(useLocation().state);
  const settings = useTeleconsultSettings();
  /** None ticked: doctors of every speciality are listed. */
  const [specialityIds, setSpecialityIds] = useState<string[]>([]);
  const [picked, setPicked] = useState({
    doctorId: search.get('doctorId') ?? '',
    // A follow-up link brings the day the doctor advised.
    date: bookableDate(search.get('date')),
    time: '',
  });
  const [symptoms, setSymptoms] = useState(draft?.symptoms ?? '');
  const [concerns, setConcerns] = useState(draft?.concerns ?? '');
  const pick = (next: Partial<typeof picked>) => setPicked((p) => ({ ...p, ...next }));

  const doctors = useDoctors({ page: 1, limit: 100, isActive: 'true', offersVideo: 'true' });
  const all = doctors.data?.items ?? [];
  const shown = all.filter((d) => !specialityIds.length || specialityIds.includes(d.department.id));
  const doctor = all.find((d) => d.id === picked.doctorId);
  const toggleSpeciality = (id: string) => {
    const next = specialityIds.includes(id) ? specialityIds.filter((s) => s !== id) : [...specialityIds, id];
    setSpecialityIds(next);
    // A doctor who is no longer in the list can't stay chosen out of sight.
    if (next.length && doctor && !next.includes(doctor.department.id)) pick({ doctorId: '', time: '' });
  };
  const book = useBookConsultation();
  const price = useBookingPrice(doctor, picked.date, familyMemberId);
  const symptomsOk = symptoms.trim().length >= 3;

  if (settings.isPending) return <PageLoader />;
  if (settings.data && !settings.data.enabled)
    return (
      <EmptyState
        title="Online consultations are not available right now"
        description="Please book a visit to the hospital instead, or try again later."
      />
    );

  const confirm = () =>
    book.mutate(
      {
        doctorId: picked.doctorId,
        date: picked.date,
        time: picked.time,
        symptoms: symptoms.trim(),
        ...(concerns.trim() && { concerns: concerns.trim() }),
        ...(familyMemberId && { familyMemberId }),
        ...(draft && { replacesId: draft.id }),
      },
      { onSuccess: (c) => navigate(`/my-consultations/${c.id}`, { replace: true, state: { booked: true } }) },
    );

  return (
    <>
      {draft && (
        <Alert tone="info" title="Select another slot">
          The time to pay for your last slot ran out. Your details are filled in: pick a new date and time.
        </Alert>
      )}

      <SpecialityStep value={specialityIds} onToggle={toggleSpeciality} />

      <Step icon={UserRound} title="Doctor">
        <QueryState
          query={doctors}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <EmptyState
              title="No doctor offers online consultations yet"
              description="Please book a hospital visit instead."
            />
          }
        >
          {() =>
            shown.length ? (
              <DoctorOptions
                doctors={shown}
                value={picked.doctorId}
                onChange={(doctorId) => pick({ doctorId, time: '' })}
                feeNote="per consultation"
              />
            ) : (
              <EmptyState
                title="No online doctor for this speciality right now"
                description="Choose another speciality, or book a hospital visit instead."
              />
            )
          }
        </QueryState>
      </Step>

      {doctor && (
        <Step icon={CalendarCheck} title="Date & time">
          <DateStrip value={picked.date} onChange={(date) => pick({ date, time: '' })} />
          {price?.hint && <p className="text-sm text-amber-800">{price.hint}</p>}
          <div className="pt-2">
            <SlotGrid doctorId={doctor.id} date={picked.date} value={picked.time} onChange={(time) => pick({ time })} noticeMinutes={settings.data?.minNoticeMinutes} />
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
            error={symptoms && !symptomsOk ? 'Describe your symptoms (at least 3 characters)' : undefined}
            hint="Required, so the doctor can prepare."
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
                {formatTimeOfDay(picked.time)} · {doctor.slotMinutes} min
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
    </>
  );
}
