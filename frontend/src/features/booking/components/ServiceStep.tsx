import { FlaskConical, House, ListChecks, Stethoscope, UserRound } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, SelectField, TextField } from '@/components/ui';
import { BookingStep, DoctorOptions, SpecialityStep } from '@/features/appointments';
import { BranchBar, type SelectedBranch } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctors } from '@/features/doctors';
import { GENDER_OPTIONS } from '@/features/family';
import { useHomeCollectionConfig, useServiceability } from '@/features/home-collection';
import { useHomeVisitConfig } from '@/features/home-visits';
import { SERVICE_LABEL, type LeadService } from '@/features/leads';
import { useTeleconsultSettings } from '@/features/teleconsult';
import { getErrorMessage } from '@/lib/api-error';
import type { Schemas } from '@/types/api';

import { changeService, type BookingDraft } from '../draft';
import { serviceProblems } from '../service';
import { StepActions } from './StepActions';
import { TestPicker } from './TestPicker';

const HINTS: Record<LeadService, string> = {
  doctor: 'Choose the doctor you want to see at the hospital.',
  video: 'Talk to a doctor by video call from home.',
  hospital: 'Choose a speciality; the hospital gives you a doctor who is free at your time.',
  lab_test: 'Come to the hospital lab to give your sample.',
  home_sample: 'A technician collects your sample at home.',
};
const SERVICES = Object.keys(HINTS) as LeadService[];

type Change = (patch: Partial<BookingDraft>) => void;

/** Step 2: the kind of service, then only what that service needs. */
export function ServiceStep({
  draft,
  onChange,
  selection,
  branchId,
  onBack,
  onNext,
}: {
  draft: BookingDraft;
  onChange: Change;
  selection: SelectedBranch;
  branchId: string;
  onBack: () => void;
  onNext: () => void;
}) {
  const [tried, setTried] = useState(false);
  const video = useTeleconsultSettings().data;
  const home = useHomeCollectionConfig().data;
  const homeVisits = useHomeVisitConfig().data;
  const area = useServiceability(draft.service === 'home_sample' ? draft.collectAt.pincode : '');
  // Switched off by the hospital: not offered.
  const off = (s: LeadService) =>
    (s === 'video' && video?.enabled === false) || (s === 'home_sample' && home?.enabled === false);
  const unavailable = draft.service && off(draft.service) ? draft.service : undefined;

  const problems = serviceProblems(draft, area.data?.serviceable);
  const errors = tried ? problems : {};
  const next = () => {
    setTried(true);
    if (!unavailable && Object.keys(problems).length === 0) onNext();
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <BookingStep icon={ListChecks} title="What do you need?">
        <div className="sm:max-w-md">
          <SelectField
            label="Service type"
            placeholder="Choose a service"
            value={unavailable ? '' : draft.service}
            onChange={(e) => {
              setTried(false);
              onChange(changeService(draft, e.target.value as BookingDraft['service']));
            }}
            options={SERVICES.filter((s) => !off(s)).map((value) => ({ value, label: SERVICE_LABEL[value] }))}
            error={errors.service}
            hint={draft.service && !unavailable ? HINTS[draft.service] : undefined}
          />
        </div>
        {unavailable && (
          <Alert tone="info">
            {SERVICE_LABEL[unavailable]} is not available right now. Please choose another service.
          </Alert>
        )}
        {homeVisits?.enabled && (
          <p className="text-sm text-slate-600">
            Need a doctor to come home?{' '}
            <Link to="/book-appointment?type=home" className="font-medium text-brand-700 hover:underline">
              Book a doctor home visit
            </Link>
          </p>
        )}
      </BookingStep>

      {!unavailable && draft.service !== '' && (
        <>
          {(draft.service === 'doctor' || draft.service === 'hospital' || draft.service === 'lab_test') && (
            <BranchBar selection={selection} branchId={branchId} className="px-1" />
          )}
          {draft.service === 'doctor' && (
            <DoctorFields draft={draft} onChange={onChange} branchId={branchId} error={errors.doctor} />
          )}
          {draft.service === 'video' && (
            <VideoFields draft={draft} onChange={onChange} error={errors.doctor} />
          )}
          {draft.service === 'hospital' && (
            <SpecialityField
              draft={draft}
              onChange={onChange}
              branchId={branchId}
              error={errors.department}
            />
          )}
          {draft.service === 'home_sample' && (
            <CollectionFields
              draft={draft}
              onChange={onChange}
              errors={errors}
              area={area.data}
              areaError={area.isError ? getErrorMessage(area.error) : undefined}
              cities={home?.cities}
            />
          )}
          {(draft.service === 'lab_test' || draft.service === 'home_sample') && (
            <BookingStep icon={FlaskConical} title="Tests">
              {errors.tests && <FieldError>{errors.tests}</FieldError>}
              <TestPicker
                where={draft.service === 'lab_test' ? { branchId } : { homeCollection: 'true' }}
                value={draft.tests}
                // With the branch they were chosen at: another may not offer them.
                onChange={(tests) => onChange({ tests, ...(draft.service === 'lab_test' && { branchId }) })}
              />
            </BookingStep>
          )}
        </>
      )}

      <StepActions onBack={onBack} onNext={next} />
    </div>
  );
}

const FieldError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="text-sm text-red-600">
    {children}
  </p>
);

function DoctorFields({
  draft,
  onChange,
  branchId,
  error,
}: {
  draft: BookingDraft;
  onChange: Change;
  branchId: string;
  error?: string;
}) {
  const { departmentIds, doctorId } = draft;
  const doctors = useDoctors(
    { page: 1, limit: 50, isActive: 'true', branchId, departmentIds: departmentIds.join(',') },
    { enabled: Boolean(branchId && departmentIds.length) },
  );
  const toggle = (id: string) => {
    const removing = departmentIds.includes(id);
    const chosen = doctors.data?.items.find((d) => d.id === doctorId);
    onChange({
      departmentIds: removing ? departmentIds.filter((d) => d !== id) : [...departmentIds, id],
      // Unticking the chosen doctor's speciality drops the doctor.
      ...(removing && chosen?.department.id === id && { doctorId: '', time: '' }),
    });
  };
  return (
    <>
      <SpecialityStep value={departmentIds} onToggle={toggle} />
      {error && !departmentIds.length && <FieldError>Choose a speciality to see its doctors</FieldError>}
      {branchId && departmentIds.length > 0 && (
        <BookingStep icon={UserRound} title="Doctor">
          {error && <FieldError>{error}</FieldError>}
          <QueryState
            query={doctors}
            isEmpty={(d) => d.items.length === 0}
            empty={
              <EmptyState
                title="No doctors available"
                description="Try other specialities, or change the branch above."
              />
            }
          >
            {({ items }) => (
              <DoctorOptions
                doctors={items}
                value={doctorId}
                onChange={(id) => onChange({ doctorId: id, branchId, time: '' })}
                feeNote="per visit"
              />
            )}
          </QueryState>
        </BookingStep>
      )}
    </>
  );
}

/** Any doctor who consults by video, whatever their branch: it makes no difference on a call. */
function VideoFields({ draft, onChange, error }: { draft: BookingDraft; onChange: Change; error?: string }) {
  const { departmentIds, doctorId } = draft;
  const doctors = useDoctors({ page: 1, limit: 100, isActive: 'true', offersVideo: 'true' });
  const all = doctors.data?.items ?? [];
  const toggle = (id: string) => {
    const next = departmentIds.includes(id) ? departmentIds.filter((s) => s !== id) : [...departmentIds, id];
    const doctor = all.find((d) => d.id === doctorId);
    onChange({
      departmentIds: next,
      // A doctor who is no longer in the list can't stay chosen out of sight.
      ...(next.length > 0 && doctor && !next.includes(doctor.department.id) && { doctorId: '', time: '' }),
    });
  };
  const shown = all.filter((d) => !departmentIds.length || departmentIds.includes(d.department.id));
  return (
    <>
      <SpecialityStep value={departmentIds} onToggle={toggle} />
      <BookingStep icon={UserRound} title="Doctor">
        {error && <FieldError>{error}</FieldError>}
        <QueryState query={doctors}>
          {() =>
            shown.length ? (
              <DoctorOptions
                doctors={shown}
                value={doctorId}
                onChange={(id) => onChange({ doctorId: id, time: '' })}
                feeNote="per consultation"
              />
            ) : (
              <EmptyState
                title="No online doctor for this speciality right now"
                description="Choose another speciality, or a doctor appointment at the hospital instead."
              />
            )
          }
        </QueryState>
      </BookingStep>
    </>
  );
}

/** A hospital visit: only the speciality. Who they see depends on the time they pick next. */
function SpecialityField({
  draft,
  onChange,
  branchId,
  error,
}: {
  draft: BookingDraft;
  onChange: Change;
  branchId: string;
  error?: string;
}) {
  const departments = useDepartmentOptions();
  const departmentId = draft.departmentIds[0] ?? '';
  const doctors = useDoctors(
    { page: 1, limit: 1, isActive: 'true', branchId, departmentId },
    { enabled: Boolean(branchId && departmentId) },
  );
  const none = departmentId && doctors.data?.meta.total === 0;
  return (
    <BookingStep icon={Stethoscope} title="Speciality">
      <div className="sm:max-w-md">
        <SelectField
          label="Speciality"
          placeholder="Choose a speciality"
          value={departmentId}
          onChange={(e) =>
            onChange({
              departmentIds: e.target.value ? [e.target.value] : [],
              branchId,
              doctorId: '',
              time: '',
            })
          }
          options={departments}
          error={error}
        />
      </div>
      {none && (
        <Alert tone="info">
          No doctor of this speciality sees patients at this branch. Try another speciality or branch.
        </Alert>
      )}
    </BookingStep>
  );
}

/** Home sample collection: whether we come to the PIN code, where exactly, and the gender the lab needs. */
function CollectionFields({
  draft,
  onChange,
  errors,
  area,
  areaError,
  cities,
}: {
  draft: BookingDraft;
  onChange: Change;
  errors: Record<string, string>;
  area?: Schemas['Serviceability'];
  areaError?: string;
  cities?: string[];
}) {
  const at = draft.collectAt;
  const set = (patch: Partial<BookingDraft['collectAt']>) => onChange({ collectAt: { ...at, ...patch } });
  // Known from the PIN code: one thing less to type.
  const areaPincode = area?.serviceable ? area.pincode : undefined;
  const fillArea = useEffectEvent(() => {
    if (!at.locality && !at.city) set({ locality: area?.area ?? '', city: area?.city ?? '' });
  });
  useEffect(() => {
    if (areaPincode) fillArea();
  }, [areaPincode]);
  const field = (key: Exclude<keyof typeof at, 'pincode'>, label: string, maxLength: number) => (
    <TextField
      label={label}
      maxLength={maxLength}
      value={at[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      error={errors[key]}
    />
  );
  return (
    <BookingStep icon={House} title="Where should we collect it?">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="PIN code"
          inputMode="numeric"
          maxLength={6}
          value={at.pincode}
          onChange={(e) =>
            // Times and charges depend on the area.
            onChange({ collectAt: { ...at, pincode: e.target.value.replace(/\D/g, '') }, time: '' })
          }
          error={
            area && !area.serviceable
              ? (area.message ?? "We don't collect samples at this PIN code yet")
              : (areaError ?? errors.pincode)
          }
          hint={
            area?.serviceable
              ? `We collect in ${area.area}, ${area.city}`
              : cities?.length
                ? `We currently collect in ${cities.join(', ')}`
                : 'We check if we collect there'
          }
        />
        <SelectField
          label="Patient's gender"
          placeholder="Choose"
          value={draft.gender}
          onChange={(e) => onChange({ gender: e.target.value as BookingDraft['gender'] })}
          options={GENDER_OPTIONS}
          error={errors.gender}
        />
        {area?.serviceable && (
          <>
            {field('houseNo', 'House / flat no.', 60)}
            {field('street', 'Street', 120)}
            {field('locality', 'Locality / area', 80)}
            {field('city', 'City', 60)}
          </>
        )}
      </div>
    </BookingStep>
  );
}
