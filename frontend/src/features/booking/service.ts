import { z } from 'zod';

import { pincodeText, titleText } from '@/lib/schemas';

import type { BookingDraft } from './draft';

const collectAtSchema = z.object({
  pincode: pincodeText,
  houseNo: z.string().trim().min(1, 'Enter the house or flat number').max(60),
  street: z.string().trim().min(1, 'Enter the street').max(120),
  locality: titleText(2, 80),
  city: titleText(2, 60),
});

/** What is still missing for the chosen service, per field. Empty: on to the date and time. */
export function serviceProblems(
  draft: Pick<BookingDraft, 'service' | 'departmentIds' | 'doctorId' | 'tests' | 'gender' | 'collectAt'>,
  /** Whether samples are collected at the PIN code (undefined: not known yet). */
  serviceable?: boolean,
): Record<string, string> {
  switch (draft.service) {
    case '':
      return { service: 'Choose a service' };
    case 'doctor':
    case 'video':
      return draft.doctorId ? {} : { doctor: 'Choose a doctor' };
    case 'hospital':
      return draft.departmentIds[0] ? {} : { department: 'Choose a speciality' };
    case 'lab_test':
      return draft.tests.length ? {} : { tests: 'Choose at least one test' };
    case 'home_sample': {
      const problems: Record<string, string> = {};
      for (const issue of collectAtSchema.safeParse(draft.collectAt).error?.issues ?? [])
        problems[issue.path.join('.')] ??= issue.message;
      if (!problems.pincode && serviceable !== true)
        problems.pincode =
          serviceable === false
            ? "We don't collect samples at this PIN code yet"
            : 'Checking this PIN code. Try again in a moment.';
      if (!draft.tests.length) problems.tests = 'Choose at least one test';
      if (!draft.gender) problems.gender = 'Choose the gender';
      return problems;
    }
  }
}
