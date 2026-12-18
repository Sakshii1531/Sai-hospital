import { z } from 'zod';

import { hospitalToday } from '@/lib/hospital-date';
import { birthDate, personName, phoneNumber } from '@/lib/schemas';
import type { Schemas } from '@/types/api';

export type Intake = NonNullable<Schemas['BookAppointmentRequest']['intake']>;

/** The first step as typed. The date of birth may be partly chosen ("1996--"): then it is not used. */
export interface PatientFields {
  name: string;
  fatherName: string;
  age: string;
  dateOfBirth: string;
  phone: string;
  address: string;
  illness: string;
}

export const EMPTY_PATIENT: PatientFields = {
  name: '',
  fatherName: '',
  age: '',
  dateOfBirth: '',
  phone: '',
  address: '',
  illness: '',
};

const MAX_AGE = 130;

/** Day, month and year all chosen. */
export const isFullDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Full years on a day, both "YYYY-MM-DD". Negative for a day before the birth. */
export function ageOn(dateOfBirth: string, day = hospitalToday()) {
  const years = Number(day.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return day.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

/** A date of birth was chosen: once it is complete, the age follows from it. */
export function withBirthDate(dateOfBirth: string, today = hospitalToday()): Partial<PatientFields> {
  if (!isFullDate(dateOfBirth)) return { dateOfBirth };
  const age = ageOn(dateOfBirth, today);
  return age < 0 ? { dateOfBirth } : { dateOfBirth, age: String(age) };
}

/**
 * An age was typed: the year of birth follows from it. The day and month can't be known, so they
 * stay open, and the date of birth counts as not given until the patient chooses them. A full date
 * that already agrees with the age is kept.
 */
export function withAge(
  typed: string,
  dateOfBirth: string,
  today = hospitalToday(),
): Pick<PatientFields, 'age' | 'dateOfBirth'> {
  const age = typed.replace(/\D/g, '').slice(0, 3);
  if (age === '' || Number(age) > MAX_AGE) return { age, dateOfBirth: '' };
  if (isFullDate(dateOfBirth) && ageOn(dateOfBirth, today) === Number(age)) return { age, dateOfBirth };
  return { age, dateOfBirth: `${Number(today.slice(0, 4)) - Number(age)}--` };
}

export const patientSchema = z
  .object({
    name: personName,
    fatherName: personName,
    age: z
      .string()
      .trim()
      .min(1, 'Enter the age, or the date of birth')
      .transform(Number)
      .pipe(
        z
          .number('Enter the age in full years')
          .int('Enter the age in full years')
          .min(0)
          .max(MAX_AGE, 'Enter a real age'),
      ),
    dateOfBirth: z.string().superRefine((value, ctx) => {
      if (!isFullDate(value)) return;
      const issue = birthDate.safeParse(value).error?.issues[0];
      if (issue) ctx.addIssue({ code: 'custom', message: issue.message });
    }),
    phone: phoneNumber,
    address: z.string().trim().min(5, 'Enter the full address').max(300),
    illness: z.string().trim().min(3, 'Tell us the illness or symptoms').max(500),
  })
  .transform(({ dateOfBirth, ...rest }): Intake => ({
    ...rest,
    ...(isFullDate(dateOfBirth) && { dateOfBirth }),
  }));

/** A typed name compared with one on record: extra spaces and capitals don't make another person. */
export const sameName = (a: string, b: string) => {
  const plain = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return plain(a) === plain(b);
};

/** The ten digits, when a contact number is an Indian mobile ("" otherwise): less to type to sign in. */
export function indianMobile(phone: string) {
  const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}
