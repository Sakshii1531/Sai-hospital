import { useState } from 'react';

import { FormActions } from '@/components/data';
import { Alert, SelectField, TextAreaField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDoctorOptions } from '@/features/doctors';
import { PatientPicker } from '@/features/users';
import { getErrorMessage } from '@/lib/api-error';
import { hospitalToday } from '@/lib/hospital-date';

import { useBookAppointment } from '../api';
import { DateStrip, SlotGrid } from './SlotPicker';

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

  const canSubmit = form.patientId && form.doctorId && form.time;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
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
      <PatientPicker value={form.patientId} onChange={(patientId) => update({ patientId })} />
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
        />
      </div>
      {form.doctorId && (
        <div className="space-y-3">
          <DateStrip value={form.date} onChange={(date) => update({ date, time: '' })} />
          <SlotGrid
            doctorId={form.doctorId}
            date={form.date}
            value={form.time}
            onChange={(time) => update({ time })}
          />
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
