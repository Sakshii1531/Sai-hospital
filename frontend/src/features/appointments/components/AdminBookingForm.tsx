import { useState } from 'react';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, SelectField, TextAreaField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDoctorOptions } from '@/features/doctors';
import { PatientPicker } from '@/features/users';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';

import { useBookAppointment } from '../api';
import { followUpOffer, priceNote, useAppointmentQuote } from '../booking-price';
import { DayCalendar, SlotGrid } from './SlotPicker';

const schema = z.object({
  patientId: z.string().min(1, 'Choose the patient'),
  doctorId: z.string().min(1, 'Choose the doctor'),
  time: z.string().min(1, 'Pick a time slot'),
});

/** Front desk: book a walk-in or phone appointment for a registered patient. */
export function AdminBookingForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({
    patientId: '',
    branchId: '',
    doctorId: '',
    date: hospitalToday(),
    time: '',
    notes: '',
  });
  const update = (next: Partial<typeof form>) => setForm((f) => ({ ...f, ...next }));

  const branches = useBranchOptions();
  const doctors = useDoctorOptions(form.branchId || undefined);
  const book = useBookAppointment();
  const quote = useAppointmentQuote(
    form.patientId && form.doctorId
      ? { patientId: form.patientId, doctorId: form.doctorId, date: form.date }
      : undefined,
  );
  const offer = followUpOffer(quote.data);

  const { errors, validate } = useFieldErrors(schema, form);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    book.mutate(
      {
        patientId: form.patientId,
        doctorId: form.doctorId,
        date: form.date,
        time: form.time,
        notes: form.notes.trim() || undefined,
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {book.isError && <Alert tone="error">{getErrorMessage(book.error)}</Alert>}
      <PatientPicker
        value={form.patientId}
        onChange={(patientId) => update({ patientId })}
        error={errors.patientId}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          label="Branch"
          placeholder="All branches"
          value={form.branchId}
          onChange={(e) => update({ branchId: e.target.value, doctorId: '', time: '' })}
          options={branches}
        />
        <SelectField
          label="Doctor"
          placeholder="Choose doctor"
          value={form.doctorId}
          onChange={(e) => update({ doctorId: e.target.value, time: '' })}
          options={doctors}
          error={errors.doctorId}
        />
      </div>
      {form.doctorId && (
        <div className="space-y-3">
          <DayCalendar value={form.date} onChange={(date) => update({ date, time: '' })} />
          <SlotGrid
            doctorId={form.doctorId}
            date={form.date}
            value={form.time}
            onChange={(time) => update({ time })}
          />
          {errors.time && <p className="text-sm text-red-600">{errors.time}</p>}
        </div>
      )}
      {quote.data && (
        <div className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3">
          <span className="text-sm text-slate-600">
            To pay
            {priceNote(quote.data) && <span className="text-brand-700"> · {priceNote(quote.data)}</span>}
            {offer && quote.data.followUp && form.date > quote.data.followUp.validUntil && (
              <span className="block text-xs text-amber-800">
                Their follow-up is {offer.what} on dates up to {offer.until}.
              </span>
            )}
          </span>
          <span className="tabular text-lg font-semibold">{formatCurrency(quote.data.fee)}</span>
        </div>
      )}
      <TextAreaField
        label="Notes (optional)"
        rows={2}
        maxLength={500}
        value={form.notes}
        onChange={(e) => update({ notes: e.target.value })}
      />
      <FormActions onCancel={onDone} isPending={book.isPending} submitLabel="Book appointment" />
    </form>
  );
}
