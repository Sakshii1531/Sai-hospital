import { ClipboardList, UserRound } from 'lucide-react';

import { BirthDateField, TextAreaField, TextField } from '@/components/ui';
import { BookingStep } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { ForWhomPicker, useFamily } from '@/features/family';
import { useFieldErrors } from '@/hooks/use-field-errors';

import type { BookingDraft } from '../draft';
import {
  isFullDate,
  mobileInput,
  nameInput,
  patientSchema,
  sameName,
  sentenceInput,
  withAge,
  withBirthDate,
  type PatientFields,
} from '../intake';
import { StepActions } from './StepActions';

/** Step 1: who the booking is for, how to reach them, and what is wrong. */
export function PatientStep({
  draft,
  onChange,
  onPickPerson,
  onNext,
}: {
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
  /** "" = the signed-in patient, else a family member: fills in what is known about them. */
  onPickPerson: (memberId: string) => void;
  onNext: () => void;
}) {
  const p = draft.patient;
  const { user } = useAuth();
  const family = useFamily({ enabled: Boolean(user) });
  const { errors, validate } = useFieldErrors(patientSchema, p);
  const set = (patch: Partial<PatientFields>) => onChange({ patient: { ...p, ...patch } });

  const member = family.data?.find((m) => sameName(m.name, p.name));
  // Neither the account holder nor a saved family member: no one is highlighted.
  const person = user && sameName(user.name, p.name) ? '' : (member?.id ?? 'someone-else');
  const onlyYear = /^\d{4}--$/.test(p.dateOfBirth);

  return (
    <form
      noValidate
      className="space-y-4 lg:space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) onNext();
      }}
    >
      <BookingStep icon={UserRound} title="Patient details">
        {user && <ForWhomPicker value={person} onChange={onPickPerson} noun="visit" />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Name"
            autoComplete="name"
            autoCapitalize="words"
            placeholder="e.g. Asha Rao"
            maxLength={100}
            value={p.name}
            onChange={(e) => onChange({ patient: { ...p, name: nameInput(e.target.value) }, relation: '' })}
            error={errors.name}
          />
          <TextField
            label="Father's name"
            autoComplete="off"
            autoCapitalize="words"
            maxLength={100}
            value={p.fatherName}
            onChange={(e) => set({ fatherName: nameInput(e.target.value) })}
            error={errors.fatherName}
          />
          <TextField
            label="Age"
            inputMode="numeric"
            maxLength={3}
            placeholder="In years"
            value={p.age}
            onChange={(e) => set(withAge(e.target.value, p.dateOfBirth))}
            error={errors.age}
            hint={isFullDate(p.dateOfBirth) ? 'Worked out from the date of birth' : undefined}
          />
          <div className="space-y-1.5">
            <BirthDateField
              label="Date of birth (optional)"
              value={p.dateOfBirth}
              onChange={(dateOfBirth) => set(withBirthDate(dateOfBirth))}
              error={errors.dateOfBirth}
            />
            {onlyYear && (
              <p className="text-sm text-slate-500">
                Year from the age. Add the day and month if you know them.
              </p>
            )}
          </div>
          <TextField
            label="Contact no."
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="10-digit mobile number"
            // Room for a pasted "+91 98765 43210".
            maxLength={20}
            value={p.phone}
            onChange={(e) => set({ phone: mobileInput(e.target.value) })}
            hint="We send the OTP to confirm the booking to this number"
            error={errors.phone}
          />
        </div>
        <TextAreaField
          label="Address"
          rows={2}
          autoComplete="street-address"
          maxLength={300}
          value={p.address}
          onChange={(e) => set({ address: sentenceInput(e.target.value) })}
          error={errors.address}
        />
        <p className="text-xs text-slate-500">
          Your details are saved as you go, so our team can call and help if you don&apos;t finish booking.
        </p>
      </BookingStep>

      <BookingStep icon={ClipboardList} title="What is the problem?">
        <TextAreaField
          label="Illness / symptoms"
          rows={3}
          maxLength={500}
          placeholder="Fever and sore throat for 3 days…"
          value={p.illness}
          onChange={(e) => set({ illness: sentenceInput(e.target.value) })}
          error={errors.illness}
          hint='For a routine visit or test, write "Check-up".'
        />
      </BookingStep>

      {/* Enter in a field continues too. */}
      <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
      <StepActions onNext={() => validate() && onNext()} />
    </form>
  );
}
