import { z } from 'zod';

import { hospitalToday } from '@/lib/hospital-date';
import { dateText, optionalText, orEmpty } from '@/lib/schemas';
import type { Prescription } from '@/types/api';

const required = (max: number, message = 'Required') => z.string().trim().min(1, message).max(max);

const medicine = z.object({
  name: required(150, 'Medicine name'),
  dosage: required(100, 'Dosage'),
  frequency: required(100, 'How often'),
  duration: required(100, 'For how long'),
  instructions: optionalText(300),
});

const test = z.object({
  /** Set when picked from the hospital's tests; cleared by typing something else. */
  testId: z.string().optional(),
  name: required(150, 'Test name'),
  instructions: optionalText(300),
});

/** The doctor's prescription, as the form edits it (mirrors the API's SavePrescriptionRequest). */
export const prescriptionFormSchema = z.object({
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis').max(1000),
  complaints: optionalText(1000),
  medicines: z.array(medicine).max(30, 'At most 30 medicines'),
  tests: z.array(test).max(30, 'At most 30 tests'),
  advice: optionalText(2000),
  /** yyyy-mm-dd, or '' for none. Not in the past. */
  followUpDate: orEmpty(
    dateText.refine((v) => v >= hospitalToday(), 'The follow-up date must be today or later'),
  )
    .transform((v) => v || undefined)
    .optional(),
});

export type PrescriptionFormValues = z.input<typeof prescriptionFormSchema>;
export type PrescriptionFormOutput = z.output<typeof prescriptionFormSchema>;

export const EMPTY_MEDICINE = { name: '', dosage: '', frequency: '', duration: '', instructions: '' };
export const EMPTY_TEST = { name: '', instructions: '' };

/** The form's starting values: the saved prescription, or a blank one with the patient's symptoms. */
export function prescriptionDefaults(
  saved: Omit<Prescription, 'consultationId'> | undefined,
  symptoms: string,
): PrescriptionFormValues {
  return {
    diagnosis: saved?.diagnosis ?? '',
    complaints: saved?.complaints ?? symptoms,
    medicines: saved?.medicines.map((m) => ({ ...m, instructions: m.instructions ?? '' })) ?? [],
    tests: saved?.tests.map((t) => ({ ...t, instructions: t.instructions ?? '' })) ?? [],
    advice: saved?.advice ?? '',
    followUpDate: saved?.followUpDate?.slice(0, 10) ?? '',
  };
}
