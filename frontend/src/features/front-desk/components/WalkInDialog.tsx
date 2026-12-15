import { CircleCheck, Phone, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { FormActions } from '@/components/data';
import { Alert, Modal, SelectField, Spinner, TextField } from '@/components/ui';
import { RELATION_LABEL, RELATION_OPTIONS } from '@/features/family';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatMobile, formatTimeOfDay } from '@/lib/format';
import { personName } from '@/lib/schemas';
import type { DeskArrival, Schemas } from '@/types/api';

import { useDeskDoctors, useDeskPatient, useDeskQuote, useWalkIn } from '../api';
import { completeMobile } from '../desk';
import { MethodPicker, type CounterMethod } from './MethodPicker';

type Relation = Schemas['FamilyMember']['relation'];
type Errors = Partial<Record<'mobile' | 'name' | 'memberName' | 'relation' | 'doctor' | 'method', string>>;

/** Someone at the desk without a booking: who they are, which doctor, and the fee, in one form. */
export function WalkInDialog({
  open,
  branchId,
  onClose,
  onBooked,
}: {
  open: boolean;
  branchId?: string;
  onClose: () => void;
  onBooked: (arrival: DeskArrival) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="New walk-in">
      <WalkInForm branchId={branchId} onClose={onClose} onBooked={onBooked} />
    </Modal>
  );
}

const nameIssue = (value: string) => personName.safeParse(value).error?.issues[0]?.message;

function WalkInForm({
  branchId,
  onClose,
  onBooked,
}: {
  branchId?: string;
  onClose: () => void;
  onBooked: (arrival: DeskArrival) => void;
}) {
  const [mobileText, setMobileText] = useState('');
  const [name, setName] = useState('');
  /** "self", a family member's id, or "new": someone of the family who isn't listed yet. */
  const [who, setWho] = useState('self');
  const [memberName, setMemberName] = useState('');
  const [relation, setRelation] = useState<Relation | ''>('');
  const [doctorId, setDoctorId] = useState('');
  /** Unset: the first free time. "": no time, the end of the queue. */
  const [pickedTime, setPickedTime] = useState<string>();
  /** Nothing is picked beforehand: money is only recorded when someone says so. */
  const [method, setMethod] = useState<CounterMethod | ''>();
  const [errors, setErrors] = useState<Errors>({});

  const mobile = completeMobile(mobileText);
  const lookup = useDeskPatient(mobile, branchId);
  const patient = mobile ? lookup.data?.patient : undefined;
  const isNew = patient === null;

  const doctors = useDeskDoctors(branchId);
  const doctor = doctors.data?.find((d) => d.id === doctorId);
  const times = doctor?.freeTimes ?? [];
  // A time someone else took meanwhile gives way to the next free one.
  const time =
    pickedTime === '' || (pickedTime && times.includes(pickedTime)) ? pickedTime : (times[0] ?? '');

  const known = patient && who !== 'self' && who !== 'new' ? who : undefined;
  const quote = useDeskQuote(
    // A family member added now has no earlier visit: the doctor's own fee.
    { branchId, doctorId, ...(who !== 'new' && { patientId: patient?.id, familyMemberId: known }) },
    { enabled: patient !== undefined },
  );
  const fee = doctorId ? quote.data?.fee : undefined;
  const walkIn = useWalkIn(branchId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found: Errors = {
      ...(!mobile && { mobile: 'Enter a valid 10-digit mobile number' }),
      ...(isNew && nameIssue(name) && { name: nameIssue(name) }),
      ...(who === 'new' && nameIssue(memberName) && { memberName: nameIssue(memberName) }),
      ...(who === 'new' && !relation && { relation: 'Choose how they are related' }),
      ...(!doctorId && { doctor: 'Choose a doctor' }),
      ...(doctorId && fee !== 0 && method === undefined && { method: 'Choose how they paid, or Pay later' }),
    };
    setErrors(found);
    if (Object.keys(found).length || !mobile || patient === undefined) return;
    walkIn.mutate(
      {
        mobile,
        ...(isNew && { name: name.trim() }),
        ...(known && { familyMemberId: known }),
        ...(who === 'new' && {
          newFamilyMember: { name: memberName.trim(), relation: relation as Relation },
        }),
        doctorId,
        ...(time && { time }),
        ...(method && fee !== 0 && { paymentMethod: method }),
      },
      { onSuccess: onBooked },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-3">
        <TextField
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoFocus
          autoComplete="off"
          placeholder="98765 43210"
          maxLength={20}
          icon={<Phone />}
          value={mobileText}
          error={errors.mobile}
          hint="For a child or an elder, use the number of the family member with them."
          endAdornment={
            mobile && lookup.isFetching ? <Spinner className="mr-2 size-4 text-brand-600" /> : null
          }
          onChange={(e) => {
            setMobileText(e.target.value);
            setWho('self');
            setErrors({});
          }}
        />
        {mobile && lookup.isError && <Alert tone="error">{getErrorMessage(lookup.error)}</Alert>}
        {patient && (
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Registered as <strong className="font-semibold">{patient.name}</strong>
            </span>
          </p>
        )}
        {isNew && (
          <>
            <p className="flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-900">
              <UserPlus className="size-4 shrink-0" aria-hidden="true" />
              <span>New patient. {formatMobile(mobile!)} can also sign in to the app later.</span>
            </p>
            <TextField
              label={who === 'new' ? 'Name of the person with this number' : 'Full name'}
              autoComplete="off"
              maxLength={100}
              value={name}
              error={errors.name}
              onChange={(e) => {
                setName(e.target.value);
                setErrors((x) => ({ ...x, name: undefined }));
              }}
            />
          </>
        )}
        {patient !== undefined && (
          <WhoPicker
            selfLabel={patient?.name ?? (name.trim() || 'This person')}
            family={patient?.family ?? []}
            value={who}
            onChange={setWho}
          />
        )}
        {patient !== undefined && who === 'new' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Patient's full name"
              autoComplete="off"
              maxLength={100}
              value={memberName}
              error={errors.memberName}
              onChange={(e) => {
                setMemberName(e.target.value);
                setErrors((x) => ({ ...x, memberName: undefined }));
              }}
            />
            <SelectField
              label="Related as"
              placeholder="Choose"
              options={RELATION_OPTIONS}
              value={relation}
              error={errors.relation}
              onChange={(e) => {
                setRelation(e.target.value as Relation);
                setErrors((x) => ({ ...x, relation: undefined }));
              }}
            />
          </div>
        )}
      </div>

      <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <SelectField
          label="Doctor"
          placeholder={doctors.isPending ? 'Loading…' : 'Choose a doctor'}
          value={doctorId}
          error={errors.doctor}
          hint={doctors.data?.length === 0 ? 'No doctor sees patients here today.' : undefined}
          options={(doctors.data ?? []).map((d) => ({
            value: d.id,
            label: `${d.name} · ${d.department.name}${d.waiting ? ` (${d.waiting} waiting)` : ''}`,
          }))}
          onChange={(e) => {
            setDoctorId(e.target.value);
            setPickedTime(undefined);
            setErrors((x) => ({ ...x, doctor: undefined }));
          }}
        />
        <SelectField
          label="Time today"
          disabled={!doctor}
          value={time}
          hint={
            doctor && times.length === 0
              ? 'No free time left: they are seen after everyone booked.'
              : undefined
          }
          options={[
            ...times.map((t, i) => ({
              value: t,
              label: `${formatTimeOfDay(t)}${i === 0 ? ' (next free)' : ''}`,
            })),
            { value: '', label: 'End of the queue' },
          ]}
          onChange={(e) => setPickedTime(e.target.value)}
        />
      </div>
      {doctors.isError && <Alert tone="error">{getErrorMessage(doctors.error)}</Alert>}

      {doctor && patient !== undefined && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm text-slate-600">Consultation fee</span>
            <span className="tabular text-xl font-semibold text-slate-900">
              {quote.data && quote.data.fee < quote.data.baseFee && (
                <s className="mr-2 text-sm font-normal text-slate-400">
                  {formatCurrency(quote.data.baseFee)}
                </s>
              )}
              {fee === undefined ? '…' : fee === 0 ? 'Nothing to pay' : formatCurrency(fee)}
            </span>
          </div>
          {quote.isError && <Alert tone="error">{getErrorMessage(quote.error)}</Alert>}
          {fee !== 0 && (
            <MethodPicker
              later
              legend="Payment"
              value={method}
              error={errors.method}
              onChange={(m) => {
                setMethod(m);
                setErrors((x) => ({ ...x, method: undefined }));
              }}
            />
          )}
        </div>
      )}

      {walkIn.isError && <Alert tone="error">{getErrorMessage(walkIn.error)}</Alert>}
      <FormActions onCancel={onClose} isPending={walkIn.isPending} submitLabel="Book & check in" />
    </form>
  );
}

function WhoPicker({
  selfLabel,
  family,
  value,
  onChange,
}: {
  selfLabel: string;
  family: Array<{ id: string; name: string; relation: Relation }>;
  value: string;
  onChange: (value: string) => void;
}) {
  const options = [
    { id: 'self', label: selfLabel },
    ...family.map((m) => ({ id: m.id, label: `${m.name} (${RELATION_LABEL[m.relation]})` })),
    { id: 'new', label: 'Someone else in the family' },
  ];
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Who is the visit for?</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={cn(
              'min-h-9 max-w-full rounded-full border px-3.5 py-1.5 text-sm font-medium break-words transition-colors',
              value === o.id
                ? 'border-brand-600 bg-brand-50 text-brand-800'
                : 'border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
