import { FlaskConical, House, ListChecks, Plus, Stethoscope, UserRound } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';

import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, SelectField, Spinner, TextField } from '@/components/ui';
import { BookingStep, DoctorOptions, SpecialityStep } from '@/features/appointments';
import { BranchBar, type SelectedBranch } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useDoctor, useDoctors } from '@/features/doctors';
import { GENDER_OPTIONS } from '@/features/family';
import { useHomeCollectionConfig, useServiceability } from '@/features/home-collection';
import { useHomeServiceability, useHomeVisitConfig } from '@/features/home-visits';
import { SERVICE_LABEL, type LeadService } from '@/features/leads';
import { useTeleconsultSettings } from '@/features/teleconsult';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';

import {
  addOnAtHome,
  addOnCollectedAtHome,
  addOnKind,
  changeService,
  emptyAddOn,
  type AddOn,
  type BookingDraft,
} from '../draft';
import { addOnProblems, serviceProblems } from '../service';
import { StepActions } from './StepActions';
import { TestPicker } from './TestPicker';

/** "Any available doctor": the doctors of the speciality whose times are offered (as in Step 3). */
const ANY_DOCTOR_POOL = 12;

/** The five services, in the order offered. A hospital visit is with a chosen doctor or any free one. */
const SERVICES = ['doctor', 'home_visit', 'video', 'lab_test', 'home_sample'] as const;
type Offered = (typeof SERVICES)[number];

const HINTS: Record<Offered, string> = {
  doctor:
    'See a doctor at the hospital: choose the branch, the speciality and the doctor (or any who is free).',
  home_visit: 'A doctor comes to your home. We check that our doctors visit your PIN code.',
  video: 'Talk to a doctor by video call from home.',
  lab_test: 'Come to the hospital lab to give your sample.',
  home_sample: 'A technician collects your sample at home.',
};

const isPin = (pincode: string) => /^\d{6}$/.test(pincode);

type Change = (patch: Partial<BookingDraft>) => void;

/** Whether the PIN code is served, as the address fields show it. */
interface PinStatus {
  /** Served: the rest of the address is asked for. */
  ok: boolean;
  error?: string;
  hint: string;
  /** Known from the PIN code, to fill in. */
  locality?: string;
  city?: string;
}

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
  const { pincode } = draft.collectAt;
  // The one home address, checked once for each service at it: samples collected there (the home
  // collection booked, or one added) and doctors visiting there.
  const collects = draft.service === 'home_sample' || addOnCollectedAtHome(draft);
  const area = useServiceability(collects ? pincode : '');
  const visits = draft.service === 'home_visit';
  const coverage = useHomeServiceability(visits && isPin(pincode) ? { pincode } : undefined);
  // Switched off by the hospital: not offered.
  const off = (s: LeadService) =>
    (s === 'video' && video?.enabled === false) ||
    (s === 'home_sample' && home?.enabled === false) ||
    (s === 'home_visit' && homeVisits?.enabled === false);
  const unavailable = draft.service && off(draft.service) ? draft.service : undefined;

  const problems = {
    ...serviceProblems(draft, area.data?.serviceable, coverage.data?.serviceable),
    ...addOnProblems(draft, area.data?.serviceable),
  };
  const errors = tried ? problems : {};
  const next = () => {
    setTried(true);
    if (!unavailable && Object.keys(problems).length === 0) onNext();
  };
  // The doctor chosen (often from their card) stays when the patient picks another way to see them
  // in the Service type above, as far as they offer it: the one place to choose it.
  const chosen = useDoctor(draft.doctorId || undefined).data;
  const pickService = (service: BookingDraft['service']) => {
    const patch = changeService(draft, service);
    const ways = ['doctor', 'video', 'home_visit'];
    const keeps =
      chosen?.id === draft.doctorId &&
      ways.includes(draft.service) &&
      ways.includes(service) &&
      (service === 'doctor' ||
        (service === 'video' && chosen.offersVideo) ||
        (service === 'home_visit' && chosen.offersHomeVisit));
    if (!chosen || !keeps) return onChange(patch);
    // At the hospital the added lab tests are at the doctor's branch: tests picked at another go.
    const toBranch = service === 'doctor' && chosen.branch.id !== branchId;
    const labThere = draft.addOn.wanted && draft.addOn.where === 'hospital';
    onChange({
      ...patch,
      doctorId: chosen.id,
      departmentIds: draft.departmentIds,
      ...(service === 'doctor' && { branchId: chosen.branch.id }),
      // Same kind of add-on (lab tests) for every way of seeing a doctor: what was added stays.
      addOn: toBranch && labThere ? { ...draft.addOn, tests: [] } : draft.addOn,
    });
  };
  /** Another service instead (no doctor comes to this PIN code): the speciality goes with it. */
  const fallBackTo = (service: 'video' | 'doctor') => {
    setTried(false);
    onChange({ ...changeService(draft, service), departmentIds: draft.departmentIds });
  };

  const collectionPin: PinStatus = {
    ok: area.data?.serviceable === true,
    error:
      area.data && !area.data.serviceable
        ? (area.data.message ?? "We don't collect samples at this PIN code yet")
        : area.isError
          ? getErrorMessage(area.error)
          : undefined,
    hint: area.data?.serviceable
      ? `We collect in ${area.data.area}, ${area.data.city}`
      : home?.cities?.length
        ? `We currently collect in ${home.cities.join(', ')}`
        : 'We check if we collect there',
    ...(area.data?.serviceable && { locality: area.data.area, city: area.data.city }),
  };
  const visitPin: PinStatus = {
    ok: coverage.data?.serviceable === true,
    error:
      coverage.data && !coverage.data.serviceable
        ? coverage.data.message || "Our doctors don't make home visits at this PIN code yet"
        : coverage.isError
          ? getErrorMessage(coverage.error)
          : undefined,
    hint: coverage.data?.serviceable
      ? `Doctors from ${coverage.data.branches.map((b) => b.name).join(', ')} visit here`
      : 'We check that our doctors visit there',
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <BookingStep icon={ListChecks} title="What do you need?">
        <div className="sm:max-w-md">
          <SelectField
            label="Service type"
            placeholder="Choose a service"
            // Any free doctor is a hospital visit too: the choice is made below.
            value={unavailable ? '' : draft.service === 'hospital' ? 'doctor' : draft.service}
            onChange={(e) => {
              setTried(false);
              pickService(e.target.value as BookingDraft['service']);
            }}
            options={SERVICES.filter((s) => !off(s)).map((value) => ({ value, label: SERVICE_LABEL[value] }))}
            error={errors.service}
            hint={
              draft.service && !unavailable
                ? HINTS[draft.service === 'hospital' ? 'doctor' : draft.service]
                : undefined
            }
          />
        </div>
        {unavailable && (
          <Alert tone="info">
            {SERVICE_LABEL[unavailable]} is not available right now. Please choose another service.
          </Alert>
        )}
      </BookingStep>

      {!unavailable && draft.service !== '' && (
        <>
          {(draft.service === 'doctor' || draft.service === 'hospital' || draft.service === 'lab_test') && (
            <BranchBar selection={selection} branchId={branchId} className="px-1" />
          )}
          {(draft.service === 'doctor' || draft.service === 'hospital') && (
            <WhichDoctor draft={draft} onChange={onChange} />
          )}
          {(draft.service === 'doctor' || draft.service === 'video' || draft.service === 'home_visit') &&
            draft.doctorId && <ChosenDoctor draft={draft} />}
          {draft.service === 'doctor' && (
            <DoctorFields
              departmentIds={draft.departmentIds}
              doctorId={draft.doctorId}
              onChange={(patch) =>
                onChange({ ...patch, ...(patch.doctorId !== undefined && { branchId, time: '' }) })
              }
              branchId={branchId}
              error={errors.doctor}
            />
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
          {draft.service === 'home_visit' && (
            <>
              <AddressFields
                title="Where should the doctor come?"
                draft={draft}
                onChange={onChange}
                errors={errors}
                pin={visitPin}
              />
              {visitPin.error && (
                <Fallbacks
                  title="No doctor visits this PIN code yet"
                  description="See a doctor by video call from home, or at the hospital."
                  videoOn={video?.enabled !== false}
                  onPick={fallBackTo}
                />
              )}
              {visitPin.ok && (
                <HomeDoctorFields
                  pincode={pincode}
                  departmentIds={draft.departmentIds}
                  doctorId={draft.doctorId}
                  onChange={(patch) =>
                    onChange({ ...patch, ...(patch.doctorId !== undefined && { time: '' }) })
                  }
                  error={errors.doctor}
                  empty={
                    <Fallbacks
                      title="No doctor of this speciality makes home visits here"
                      description="Choose another speciality, or see a doctor by video call or at the hospital."
                      videoOn={video?.enabled !== false}
                      onPick={fallBackTo}
                    />
                  }
                />
              )}
            </>
          )}
          {draft.service === 'home_sample' && (
            <AddressFields
              title="Where should we collect it?"
              draft={draft}
              onChange={onChange}
              errors={errors}
              pin={collectionPin}
              withGender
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
          <AddOnFields
            draft={draft}
            onChange={onChange}
            selection={selection}
            branchId={branchId}
            errors={errors}
            homeVisits={homeVisits?.enabled === true}
            homeCollection={home?.enabled === true}
            collectionPin={collectionPin}
          />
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

/** Radio cards for a choice of two or three. */
function Choice<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
}: {
  name: string;
  legend: string;
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-slate-700">{legend}</legend>
      <div
        className={cn(
          'grid grid-cols-1 gap-2 sm:max-w-xl',
          options.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
        )}
      >
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium',
              value === o.value ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200',
            )}
          >
            <input
              type="radio"
              name={name}
              className="accent-brand-600"
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Nobody comes to this address: the other ways to see a doctor, one tap away. */
function Fallbacks({
  title,
  description,
  videoOn,
  onPick,
}: {
  title: string;
  description: string;
  videoOn: boolean;
  onPick: (service: 'video' | 'doctor') => void;
}) {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {videoOn && (
            <Button size="sm" onClick={() => onPick('video')}>
              Video Consultation
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => onPick('doctor')}>
            Hospital Visit
          </Button>
        </div>
      }
    />
  );
}

/** A hospital visit: with the doctor the patient chooses, or with any doctor free at their time. */
function WhichDoctor({ draft, onChange }: { draft: BookingDraft; onChange: Change }) {
  return (
    <BookingStep icon={Stethoscope} title="Which doctor?">
      <Choice
        name="which-doctor"
        legend="Do you want a particular doctor?"
        value={draft.service === 'hospital' ? 'hospital' : 'doctor'}
        options={[
          { value: 'doctor', label: 'Choose a doctor' },
          { value: 'hospital', label: 'Any available doctor' },
        ]}
        // The speciality stays (any doctor takes one); the doctor and time are chosen again.
        onChange={(service) =>
          onChange({
            service,
            doctorId: '',
            time: '',
            ...(service === 'hospital' && { departmentIds: draft.departmentIds.slice(0, 1) }),
          })
        }
      />
    </BookingStep>
  );
}

/**
 * The doctor chosen, often already from their card: who, where and the fee. How to see them
 * (hospital, video, home) is the Service type above, not asked again here.
 */
function ChosenDoctor({ draft }: { draft: BookingDraft }) {
  const { data: doctor } = useDoctor(draft.doctorId);
  if (!doctor) return null;
  const fee =
    draft.service === 'home_visit' && doctor.homeVisitFee
      ? `₹${doctor.consultationFee} per consultation + ₹${doctor.homeVisitFee} home-visit fee`
      : `₹${doctor.consultationFee} per consultation`;
  return (
    <BookingStep icon={UserRound} title="Your doctor">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <p className="font-semibold text-slate-900">{doctor.name}</p>
          <p className="text-sm text-slate-600">
            {doctor.department.name}
            {draft.service !== 'video' && ` · ${doctor.branch.name}`}
          </p>
        </div>
        <p className="text-sm text-slate-700">{fee}</p>
      </div>
    </BookingStep>
  );
}

/** One or more specialities, then one of their active doctors at the branch. */
function DoctorFields({
  departmentIds,
  doctorId,
  onChange,
  branchId,
  error,
}: {
  departmentIds: string[];
  doctorId: string;
  onChange: (patch: { departmentIds?: string[]; doctorId?: string }) => void;
  branchId: string;
  error?: string;
}) {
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
      ...(removing && chosen?.department.id === id && { doctorId: '' }),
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
                onChange={(id) => onChange({ doctorId: id })}
                feeNote="per visit"
              />
            )}
          </QueryState>
        </BookingStep>
      )}
    </>
  );
}

const ADD_ON = {
  lab: {
    question: 'Do you also want to add a Lab Test?',
    homeQuestion: 'Do you also want to add a Lab Test or Home Sample Collection?',
    hint: 'Book the tests with it, and pay for both together.',
  },
  doctor: {
    question: 'Do you also want to add a Doctor Consultation?',
    homeQuestion: 'Do you also want to add a Doctor Consultation?',
    hint: 'See a doctor as well, and pay for both together.',
  },
};

/**
 * "Do you also want…?" lab tests (at the lab or collected at home) with a doctor, or a doctor (at
 * the hospital or at home) with lab tests. No by default, which leaves the booking of the one
 * service as it was; yes opens what the added one needs.
 */
function AddOnFields({
  draft,
  onChange,
  selection,
  branchId,
  errors,
  homeVisits,
  homeCollection,
  collectionPin,
}: {
  draft: BookingDraft;
  onChange: Change;
  selection: SelectedBranch;
  branchId: string;
  errors: Record<string, string>;
  /** The hospital offers doctors' home visits. */
  homeVisits: boolean;
  /** The hospital collects samples at home. */
  homeCollection: boolean;
  /** Whether samples are collected at the address's PIN code. */
  collectionPin: PinStatus;
}) {
  const kind = addOnKind(draft.service);
  if (!kind) return null;
  const { addOn } = draft;
  const set = (patch: Partial<AddOn>) => onChange({ addOn: { ...addOn, ...patch } });
  // With a home collection the doctor can come to the same address.
  const canComeHome = kind === 'doctor' && draft.service === 'home_sample' && homeVisits;
  // With a doctor the tests can be collected at home instead of at the lab.
  const canCollect = kind === 'lab' && homeCollection;
  const atHome = (canComeHome || canCollect) && addOn.where === 'home';
  // The doctor comes home: the address is known already, and the samples are taken there too.
  const sameAddress = draft.service === 'home_visit';
  // Video calls and home services have no branch of their own: the added part is at the one chosen here.
  const ownBranch =
    (draft.service === 'video' || draft.service === 'home_sample' || draft.service === 'home_visit') &&
    !atHome;
  const places = canComeHome
    ? {
        question: 'Where should the doctor see you?',
        hospital: 'At the hospital',
        home: 'At home (doctor home visit)',
      }
    : {
        question: 'Where should we take the sample?',
        hospital: 'At the hospital lab',
        home: 'Collected at home',
      };
  return (
    <>
      <BookingStep icon={Plus} title={kind === 'lab' ? 'Add a lab test' : 'Add a doctor consultation'}>
        <Choice
          name="add-on"
          legend={canCollect ? ADD_ON[kind].homeQuestion : ADD_ON[kind].question}
          value={addOn.wanted ? 'yes' : 'no'}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ]}
          // No: nothing chosen for it is kept, so nothing of it can be booked by mistake. Yes with a
          // home visit: the samples are best taken at the same address.
          onChange={(answer) =>
            onChange({
              addOn:
                answer === 'yes'
                  ? { ...addOn, wanted: true, ...(sameAddress && canCollect && { where: 'home' as const }) }
                  : emptyAddOn(),
            })
          }
        />
        {addOn.wanted && <p className="text-sm text-slate-600">{ADD_ON[kind].hint}</p>}
        {addOn.wanted && (canComeHome || canCollect) && (
          <Choice
            name="add-on-where"
            legend={places.question}
            value={addOn.where}
            options={[
              { value: 'hospital', label: places.hospital },
              { value: 'home', label: places.home },
            ]}
            // Other doctors, tests and times: nothing chosen for the other place is kept.
            onChange={(where) =>
              set({
                where,
                departmentIds: [],
                doctorId: '',
                tests: [],
                date: '',
                time: '',
                collectionWindow: '',
              })
            }
          />
        )}
      </BookingStep>

      {addOn.wanted && ownBranch && <BranchBar selection={selection} branchId={branchId} className="px-1" />}
      {addOn.wanted && kind === 'lab' && atHome && !sameAddress && (
        <AddressFields
          title="Where should we collect it?"
          draft={draft}
          onChange={onChange}
          errors={errors}
          pin={collectionPin}
          withGender
        />
      )}
      {addOn.wanted && kind === 'lab' && atHome && sameAddress && (
        <BookingStep icon={House} title="Sample collection at the same address">
          {/* Checked on its own: doctors may visit a PIN code our technicians don't cover yet. */}
          {collectionPin.error ? (
            <Alert tone="info">
              {collectionPin.error.replace(/\.$/, '')}. The doctor can still come; choose the hospital lab for
              the tests, or answer No.
            </Alert>
          ) : (
            <p className="text-sm text-slate-600">
              {collectionPin.ok
                ? collectionPin.hint
                : 'Enter the address above: we check that we collect there.'}
            </p>
          )}
          {errors.addOnPincode && !collectionPin.error && <FieldError>{errors.addOnPincode}</FieldError>}
          <div className="sm:max-w-xs">
            <GenderField draft={draft} onChange={onChange} error={errors.gender} />
          </div>
        </BookingStep>
      )}
      {addOn.wanted && kind === 'lab' && (
        <BookingStep icon={FlaskConical} title="Lab tests">
          {errors.addOnTests && <FieldError>{errors.addOnTests}</FieldError>}
          <TestPicker
            where={atHome ? { homeCollection: 'true' } : { branchId }}
            value={addOn.tests}
            onChange={(tests) => set({ tests })}
          />
        </BookingStep>
      )}
      {addOn.wanted && kind === 'doctor' && atHome && (
        <HomeDoctorFields
          pincode={draft.collectAt.pincode}
          departmentIds={addOn.departmentIds}
          doctorId={addOn.doctorId}
          onChange={(patch) => set({ ...patch, ...(patch.doctorId !== undefined && { time: '' }) })}
          error={errors.addOnDoctor}
          uncovered={(message) => (
            // Collected here, but no doctor visits: said of the doctor, the collection stands.
            <Alert tone="info">{message} You can see the doctor at the hospital instead.</Alert>
          )}
          empty={
            <EmptyState
              title="No doctor makes home visits here for this speciality"
              description="Choose another speciality, or see the doctor at the hospital."
            />
          }
        />
      )}
      {addOn.wanted && kind === 'doctor' && !atHome && (
        <DoctorFields
          departmentIds={addOn.departmentIds}
          doctorId={addOn.doctorId}
          // A new doctor has other times.
          onChange={(patch) => set({ ...patch, ...(patch.doctorId !== undefined && { time: '' }) })}
          branchId={branchId}
          error={errors.addOnDoctor}
        />
      )}
    </>
  );
}

/**
 * Doctors who make home visits at a PIN code: first whether a branch's doctors go there, then
 * those of them (of the specialities chosen) who are enabled for home visits.
 */
function HomeDoctorFields({
  pincode,
  departmentIds,
  doctorId,
  onChange,
  error,
  uncovered,
  empty,
}: {
  pincode: string;
  departmentIds: string[];
  doctorId: string;
  onChange: (patch: { departmentIds?: string[]; doctorId?: string }) => void;
  error?: string;
  /** No doctor visits the PIN code (the caller may say so itself, then this is not needed). */
  uncovered?: (message: string) => ReactNode;
  /** No doctor of the specialities chosen. */
  empty: ReactNode;
}) {
  const coverage = useHomeServiceability(isPin(pincode) ? { pincode } : undefined);
  const branchIds = coverage.data?.serviceable ? coverage.data.branches.map((b) => b.id) : [];
  const doctors = useDoctors(
    { page: 1, limit: 100, isActive: 'true', offersHomeVisit: 'true' },
    { enabled: branchIds.length > 0 },
  );
  const near = (doctors.data?.items ?? []).filter((d) => branchIds.includes(d.branch.id));
  const shown = near.filter((d) => !departmentIds.length || departmentIds.includes(d.department.id));
  // A doctor chosen before (from their card, or for another PIN code) who doesn't visit here.
  const gone = Boolean(doctorId && doctors.isSuccess && !near.some((d) => d.id === doctorId));
  const drop = useEffectEvent(() => onChange({ doctorId: '' }));
  useEffect(() => {
    if (gone) drop();
  }, [gone]);
  const toggle = (id: string) => {
    const next = departmentIds.includes(id) ? departmentIds.filter((s) => s !== id) : [...departmentIds, id];
    const doctor = near.find((d) => d.id === doctorId);
    onChange({
      departmentIds: next,
      ...(next.length > 0 && doctor && !next.includes(doctor.department.id) && { doctorId: '' }),
    });
  };

  if (!isPin(pincode))
    return (
      <BookingStep icon={House} title="Doctor at home">
        {error && <FieldError>{error}</FieldError>}
        <p className="text-sm text-slate-600">Enter the PIN code above to see the doctors who visit there.</p>
      </BookingStep>
    );
  if (coverage.isPending) return <Spinner className="size-5 text-brand-600" />;
  if (!coverage.data?.serviceable)
    return uncovered ? (
      <BookingStep icon={House} title="Doctor at home">
        {error && <FieldError>{error}</FieldError>}
        {uncovered(coverage.data?.message || "Our doctors don't make home visits at this PIN code yet.")}
      </BookingStep>
    ) : null;
  return (
    <>
      <SpecialityStep value={departmentIds} onToggle={toggle} />
      <BookingStep icon={UserRound} title="Doctor at home">
        {error && <FieldError>{error}</FieldError>}
        <p className="text-sm text-slate-600">
          Only doctors who make home visits at this address. A home-visit fee is added.
        </p>
        <QueryState query={doctors}>
          {() =>
            shown.length ? (
              <DoctorOptions
                doctors={shown}
                value={doctorId}
                onChange={(id) => onChange({ doctorId: id })}
                feeNote="per consultation"
              />
            ) : (
              empty
            )
          }
        </QueryState>
      </BookingStep>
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
                description="Choose another speciality, or a Hospital Visit instead."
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
  // The same doctors whose free times Step 3 offers (and the same request, so it is asked once).
  const doctors = useDoctors(
    { page: 1, limit: ANY_DOCTOR_POOL, isActive: 'true', branchId, departmentId },
    { enabled: Boolean(branchId && departmentId) },
  );
  const pool = doctors.data?.items ?? [];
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
      {pool.length > 0 && (
        <div className="text-sm text-slate-600">
          <p>
            <span className="font-medium text-slate-800">Doctors who may see you:</span>{' '}
            {pool.map((d) => `${d.name} (₹${d.consultationFee})`).join(', ')}
          </p>
          <p className="mt-1">You pick a time next; the doctor free then sees you (the lower fee first).</p>
        </div>
      )}
    </BookingStep>
  );
}

function GenderField({ draft, onChange, error }: { draft: BookingDraft; onChange: Change; error?: string }) {
  return (
    <SelectField
      label="Patient's gender"
      placeholder="Choose"
      value={draft.gender}
      onChange={(e) => onChange({ gender: e.target.value as BookingDraft['gender'] })}
      options={GENDER_OPTIONS}
      error={error}
    />
  );
}

/**
 * The home address, for a home collection or a doctor's home visit: first the PIN code (whether we
 * go there), then the rest. A collection also needs the gender the lab asks for.
 */
function AddressFields({
  title,
  draft,
  onChange,
  errors,
  pin,
  withGender = false,
}: {
  title: string;
  draft: BookingDraft;
  onChange: Change;
  errors: Record<string, string>;
  pin: PinStatus;
  withGender?: boolean;
}) {
  const at = draft.collectAt;
  const set = (patch: Partial<BookingDraft['collectAt']>) => onChange({ collectAt: { ...at, ...patch } });
  // Known from the PIN code: one thing less to type.
  const fillArea = useEffectEvent(() => {
    if (!at.locality && !at.city && pin.locality) set({ locality: pin.locality, city: pin.city ?? '' });
  });
  useEffect(() => {
    if (pin.ok) fillArea();
  }, [pin.ok, at.pincode]);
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
    <BookingStep icon={House} title={title}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="PIN code"
          inputMode="numeric"
          maxLength={6}
          value={at.pincode}
          onChange={(e) => {
            const collectAt = { ...at, pincode: e.target.value.replace(/\D/g, '') };
            // Times and charges depend on the area: of a collection, and of a doctor coming there.
            const doctorHome = addOnAtHome(draft);
            const homeAddOn = doctorHome || addOnCollectedAtHome(draft);
            onChange({
              collectAt,
              ...(draft.service === 'home_sample' && { time: '' }),
              ...(homeAddOn && { addOn: { ...draft.addOn, time: '', ...(doctorHome && { doctorId: '' }) } }),
            });
          }}
          error={pin.error ?? errors.pincode}
          hint={pin.hint}
        />
        {withGender && <GenderField draft={draft} onChange={onChange} error={errors.gender} />}
        {pin.ok && (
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
