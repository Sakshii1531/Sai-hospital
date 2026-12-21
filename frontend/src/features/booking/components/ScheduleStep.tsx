import { useQueries } from '@tanstack/react-query';
import { CalendarCheck, FlaskConical, House, Stethoscope, UserRound } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';

import { EmptyState, PageLoader } from '@/components/feedback';
import { Alert, DateAndTimes, Spinner } from '@/components/ui';
import {
  APP_BOOKING_NOTICE_MINUTES,
  appointmentKeys,
  appointmentsApi,
  BookingStep,
  DayCalendar,
  firstWorkDay,
  SlotGrid,
  SlotTiles,
} from '@/features/appointments';
import { useDoctor, useDoctors } from '@/features/doctors';
import { CollectionSlotPicker, useHomeCollectionConfig } from '@/features/home-collection';
import { HomeSlotGrid, useHomeVisitConfig } from '@/features/home-visits';
import { CollectionWindowPicker } from '@/features/lab-orders';
import { SERVICE_LABEL } from '@/features/leads';
import { useTeleconsultSettings } from '@/features/teleconsult';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { Doctor } from '@/types/api';

import { sharedSlots } from '../any-doctor';
import {
  addOnAtHome,
  addOnCollectedAtHome,
  addOnDate,
  chosenAddOn,
  needsFasting,
  type AddOn,
  type BookingDraft,
} from '../draft';
import { StepActions } from './StepActions';

/** A speciality with more doctors than this shows the first ones' times: each is a request. */
const MAX_DOCTORS = 12;

const addressLine = (at: BookingDraft['collectAt']) =>
  [at.houseNo, at.street, at.locality, at.city, at.pincode].map((x) => x.trim()).join(', ');

const day = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** Step 3: the day, and the time where the service has times. */
export function ScheduleStep({
  draft,
  onChange,
  branchId,
  onBack,
  onNext,
}: {
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
  branchId: string;
  onBack: () => void;
  onNext: () => void;
}) {
  const { service, date, time } = draft;
  const [tried, setTried] = useState(false);
  const settings = useTeleconsultSettings().data;
  const collection = useHomeCollectionConfig().data;
  const isLab = service === 'lab_test';
  // Until the patient chooses, it follows the tests: the fasting morning if one needs it.
  const fasting = needsFasting(draft);
  const ready = isLab ? Boolean(date) : Boolean(date && time);
  // An added doctor or home collection needs a time of its own; tests at the lab only a day, which has a default.
  const addOnReady =
    (chosenAddOn(draft) !== 'doctor' && !addOnCollectedAtHome(draft)) || Boolean(draft.addOn.time);
  const next = () => {
    setTried(true);
    if (ready && addOnReady) onNext();
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <BookingStep
        icon={CalendarCheck}
        // Two services: each picker says which it is for.
        title={chosenAddOn(draft) && service ? `${SERVICE_LABEL[service]}: date & time` : 'Date & time'}
      >
        {service === 'home_sample' ? (
          <>
            {fasting && <p className="text-sm text-amber-800">Fasting tests: morning times are best.</p>}
            <CollectionSlotPicker
              pincode={draft.collectAt.pincode}
              days={collection?.maxDaysAhead ?? 14}
              date={date}
              slotStart={time}
              onChange={(slot) => onChange({ date: slot.date, time: slot.slotStart })}
            />
          </>
        ) : (
          <DateAndTimes>
            {service === 'doctor' || service === 'video' || service === 'home_visit' ? (
              <DoctorCalendar
                doctorId={draft.doctorId}
                // Home visits have hours of their own.
                home={service === 'home_visit'}
                value={date}
                onChange={(d) => onChange({ date: d, time: '' })}
              />
            ) : (
              <DayCalendar
                value={date}
                onChange={(d) =>
                  onChange({ date: d, time: '', ...(service === 'hospital' && { doctorId: '' }) })
                }
              />
            )}
            <div>
              {isLab && (
                <CollectionWindowPicker
                  value={draft.collectionWindow || (fasting ? 'fasting_morning' : 'anytime')}
                  onChange={(collectionWindow) => onChange({ collectionWindow })}
                  needsFasting={fasting}
                />
              )}
              {(service === 'doctor' || service === 'video') && (
                <SlotGrid
                  doctorId={draft.doctorId}
                  date={date}
                  value={time}
                  onChange={(t) => onChange({ time: t })}
                  noticeMinutes={
                    service === 'video' ? settings?.minNoticeMinutes : APP_BOOKING_NOTICE_MINUTES
                  }
                />
              )}
              {service === 'hospital' && (
                <AnyDoctorTimes draft={draft} onChange={onChange} branchId={branchId} />
              )}
              {service === 'home_visit' && (
                <HomeSlotGrid
                  doctorId={draft.doctorId}
                  date={date}
                  value={time}
                  onChange={(t) => onChange({ time: t })}
                />
              )}
            </div>
          </DateAndTimes>
        )}
        {service === 'home_visit' && (
          <p className="text-sm text-slate-600">At {addressLine(draft.collectAt)}</p>
        )}
        {tried && !ready && <Alert tone="error">Pick a time to continue</Alert>}
      </BookingStep>
      <AddOnSchedule draft={draft} onChange={onChange} error={tried && !addOnReady} />
      <StepActions
        onBack={onBack}
        onNext={next}
        summary={ready && (isLab ? day(date) : `${day(date)} · ${formatTimeOfDay(time)}`)}
      />
    </div>
  );
}

/** The added service: the lab tests' day and window, or the added doctor's day and time. */
function AddOnSchedule({
  draft,
  onChange,
  error,
}: {
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
  error: boolean;
}) {
  const kind = chosenAddOn(draft);
  const { addOn } = draft;
  const set = (patch: Partial<AddOn>) => onChange({ addOn: { ...addOn, ...patch } });
  const collection = useHomeCollectionConfig().data;
  const date = addOnDate(draft);
  if (kind === 'lab' && addOnCollectedAtHome(draft)) {
    const fasting = needsFasting(addOn);
    return (
      <BookingStep icon={House} title="Home sample collection: date & time">
        {fasting && <p className="text-sm text-amber-800">Fasting tests: morning times are best.</p>}
        <CollectionSlotPicker
          pincode={draft.collectAt.pincode}
          days={collection?.maxDaysAhead ?? 14}
          date={date}
          slotStart={addOn.time}
          onChange={(slot) => set({ date: slot.date, time: slot.slotStart })}
        />
        {error && <Alert tone="error">Pick a time for the home sample collection to continue</Alert>}
      </BookingStep>
    );
  }
  if (kind === 'lab') {
    const fasting = needsFasting(addOn);
    return (
      <BookingStep icon={FlaskConical} title="Lab test date">
        <DateAndTimes>
          <DayCalendar value={date} onChange={(d) => set({ date: d })} />
          <div className="space-y-3">
            <p className="text-sm text-slate-600">
              {date === draft.date
                ? 'Same day as your first booking. Pick another day if you prefer.'
                : 'A different day from your first booking.'}
            </p>
            <CollectionWindowPicker
              value={addOn.collectionWindow || (fasting ? 'fasting_morning' : 'anytime')}
              onChange={(collectionWindow) => set({ collectionWindow })}
              needsFasting={fasting}
            />
          </div>
        </DateAndTimes>
      </BookingStep>
    );
  }
  if (kind === 'doctor' && addOnAtHome(draft)) {
    const at = draft.collectAt;
    return (
      <BookingStep icon={House} title="Doctor home visit: date & time">
        <p className="text-sm text-slate-600">At {addressLine(at)}</p>
        <DateAndTimes>
          <DoctorCalendar
            doctorId={addOn.doctorId}
            home
            value={date}
            onChange={(d) => set({ date: d, time: '' })}
          />
          <div>
            <HomeSlotGrid
              doctorId={addOn.doctorId}
              date={date}
              value={addOn.time}
              onChange={(t) => set({ time: t, date })}
            />
          </div>
        </DateAndTimes>
        {error && <Alert tone="error">Pick a time for the doctor&apos;s home visit to continue</Alert>}
      </BookingStep>
    );
  }
  if (kind === 'doctor')
    return (
      <BookingStep icon={Stethoscope} title="Doctor consultation: date & time">
        <DateAndTimes>
          <DoctorCalendar
            doctorId={addOn.doctorId}
            value={date}
            onChange={(d) => set({ date: d, time: '' })}
          />
          <div>
            <SlotGrid
              doctorId={addOn.doctorId}
              date={date}
              value={addOn.time}
              // The day goes with the time: it no longer follows the first booking's day.
              onChange={(t) => set({ time: t, date })}
              noticeMinutes={APP_BOOKING_NOTICE_MINUTES}
            />
          </div>
        </DateAndTimes>
        {error && <Alert tone="error">Pick a time for the doctor consultation to continue</Alert>}
      </BookingStep>
    );
  return null;
}

/**
 * The days a chosen doctor works (at the hospital or, for `home`, on home visits): the others
 * can't be picked, and a day off chosen before moves to their next working day.
 */
function DoctorCalendar({
  doctorId,
  home = false,
  value,
  onChange,
}: {
  doctorId: string;
  home?: boolean;
  value: string;
  onChange: (date: string) => void;
}) {
  const { data: doctor } = useDoctor(doctorId || undefined);
  // Home visits are booked only as far ahead as the hospital allows.
  const homeDays = useHomeVisitConfig().data?.maxDaysAhead;
  const until = home && homeDays ? addDays(hospitalToday(), homeDays) : undefined;
  const schedule = home ? doctor?.homeVisitSchedule : doctor?.schedule;
  // No hours set: every day stays open, the times say the rest.
  const workDays = schedule?.length ? [...new Set(schedule.map((s) => s.day))] : undefined;
  const open = workDays ? firstWorkDay(value, workDays) : value;
  const move = useEffectEvent(() => onChange(open));
  useEffect(() => {
    if (open !== value) move();
  }, [open, value]);
  return <DayCalendar value={value} onChange={onChange} workDays={workDays} until={until} />;
}

/** A visit booked by speciality: every time one of its doctors is free. */
function AnyDoctorTimes({
  draft,
  onChange,
  branchId,
}: {
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
  branchId: string;
}) {
  const doctors = useDoctors(
    { page: 1, limit: MAX_DOCTORS, isActive: 'true', branchId, departmentId: draft.departmentIds[0] },
    { enabled: Boolean(branchId) },
  );
  if (doctors.isPending) return <PageLoader />;
  if (!doctors.data?.items.length)
    return (
      <EmptyState
        title="No doctors available"
        description="Go back and choose another speciality or branch."
      />
    );
  return <SharedTimes doctors={doctors.data.items} draft={draft} onChange={onChange} />;
}

function SharedTimes({
  doctors,
  draft,
  onChange,
}: {
  doctors: Doctor[];
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
}) {
  const { date, time } = draft;
  const days = useQueries({
    queries: doctors.map((d) => ({
      queryKey: appointmentKeys.availability({
        doctorId: d.id,
        date,
        noticeMinutes: APP_BOOKING_NOTICE_MINUTES,
      }),
      queryFn: () =>
        appointmentsApi.availability({ doctorId: d.id, date, noticeMinutes: APP_BOOKING_NOTICE_MINUTES }),
      staleTime: 15_000,
      refetchInterval: 60_000,
    })),
  });
  if (days.some((d) => d.isPending)) return <Spinner className="size-5 text-brand-600" />;
  if (days.every((d) => d.isError))
    return <Alert tone="error">Couldn&apos;t load times. Try another date.</Alert>;

  const slots = sharedSlots(doctors, (id) => days[doctors.findIndex((d) => d.id === id)]?.data?.slots ?? []);
  if (!slots.some((s) => s.available))
    return <p className="text-sm text-slate-500">No open times on this day. Please pick another date.</p>;
  const doctor = time ? doctors.find((d) => d.id === draft.doctorId) : undefined;
  return (
    <div className="space-y-4">
      <SlotTiles
        slots={slots}
        value={time}
        onChange={(t) => onChange({ time: t, doctorId: slots.find((s) => s.time === t)?.doctorId ?? '' })}
      />
      {doctor && (
        <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-slate-800">
          <UserRound className="size-4 shrink-0 text-brand-700" aria-hidden="true" />
          <span>
            You will see <span className="font-semibold">{doctor.name}</span> ({doctor.qualification}),{' '}
            {formatCurrency(doctor.consultationFee)} per visit.
          </span>
        </p>
      )}
    </div>
  );
}
