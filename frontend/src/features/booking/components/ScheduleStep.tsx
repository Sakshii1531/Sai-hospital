import { useQueries } from '@tanstack/react-query';
import { CalendarCheck, UserRound } from 'lucide-react';
import { useState } from 'react';

import { EmptyState, PageLoader } from '@/components/feedback';
import { Alert, DateAndTimes, Spinner } from '@/components/ui';
import {
  appointmentKeys,
  appointmentsApi,
  BookingStep,
  DayCalendar,
  SlotGrid,
  SlotTiles,
} from '@/features/appointments';
import { useDoctors } from '@/features/doctors';
import { CollectionSlotPicker, useHomeCollectionConfig } from '@/features/home-collection';
import { CollectionWindowPicker } from '@/features/lab-orders';
import { useTeleconsultSettings } from '@/features/teleconsult';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import type { Doctor } from '@/types/api';

import { sharedSlots } from '../any-doctor';
import { needsFasting, type BookingDraft } from '../draft';
import { StepActions } from './StepActions';

/** A speciality with more doctors than this shows the first ones' times: each is a request. */
const MAX_DOCTORS = 12;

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
  const next = () => {
    setTried(true);
    if (ready) onNext();
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <BookingStep icon={CalendarCheck} title="Date & time">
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
            <DayCalendar
              value={date}
              onChange={(d) =>
                onChange({ date: d, time: '', ...(service === 'hospital' && { doctorId: '' }) })
              }
            />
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
                  noticeMinutes={service === 'video' ? settings?.minNoticeMinutes : undefined}
                />
              )}
              {service === 'hospital' && (
                <AnyDoctorTimes draft={draft} onChange={onChange} branchId={branchId} />
              )}
            </div>
          </DateAndTimes>
        )}
        {tried && !ready && <Alert tone="error">Pick a time to continue</Alert>}
      </BookingStep>
      <StepActions
        onBack={onBack}
        onNext={next}
        summary={ready && (isLab ? day(date) : `${day(date)} · ${formatTimeOfDay(time)}`)}
      />
    </div>
  );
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
      queryKey: appointmentKeys.availability({ doctorId: d.id, date }),
      queryFn: () => appointmentsApi.availability({ doctorId: d.id, date }),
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
