import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';

import { Button } from '@/components/ui';
import { WEEKDAYS } from '@/lib/format';

import type { DoctorFormOutput, DoctorFormValues } from './doctor-form-schema';

const inputClass =
  'h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';

/** Weekly consultation hours: any number of blocks per weekday (e.g. morning + evening OPD). */
export function ScheduleEditor({
  control,
  register,
  errors,
}: {
  control: Control<DoctorFormValues, unknown, DoctorFormOutput>;
  register: UseFormRegister<DoctorFormValues>;
  errors: FieldErrors<DoctorFormValues>;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: 'schedule' });

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-slate-700">Weekly OPD hours</legend>
      {fields.length === 0 && (
        <p className="text-sm text-slate-500">No hours yet: patients can't book this doctor.</p>
      )}
      {fields.map((field, index) => {
        const rowError = errors.schedule?.[index];
        return (
          <div key={field.id} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Day"
                className={inputClass}
                {...register(`schedule.${index}.day`, { valueAsNumber: true })}
              >
                {WEEKDAYS.map((day, i) => (
                  <option key={day} value={i}>
                    {day}
                  </option>
                ))}
              </select>
              <input
                type="time"
                aria-label="From"
                className={inputClass}
                {...register(`schedule.${index}.start`)}
              />
              <span className="text-sm text-slate-500">to</span>
              <input
                type="time"
                aria-label="To"
                className={inputClass}
                {...register(`schedule.${index}.end`)}
              />
              <Button variant="ghost" size="sm" aria-label="Remove hours" onClick={() => remove(index)}>
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {rowError && (
              <p className="text-sm text-red-600">
                {rowError.end?.message ?? rowError.start?.message ?? rowError.message}
              </p>
            )}
          </div>
        );
      })}
      {errors.schedule?.message && <p className="text-sm text-red-600">{errors.schedule.message}</p>}
      <Button variant="secondary" size="sm" onClick={() => append({ day: 1, start: '09:00', end: '13:00' })}>
        <Plus className="size-4" aria-hidden="true" />
        Add hours
      </Button>
    </fieldset>
  );
}
