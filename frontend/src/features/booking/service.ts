import { z } from 'zod';

import { pincodeText, titleText } from '@/lib/schemas';

import { addOnCollectedAtHome, chosenAddOn, type BookingDraft } from './draft';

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
  /** A doctor's home visit: whether any branch's doctors visit the PIN code (undefined: not known yet). */
  visitable?: boolean,
): Record<string, string> {
  switch (draft.service) {
    case '':
      return { service: 'Choose a service' };
    case 'doctor':
    case 'video':
      return draft.doctorId ? {} : { doctor: 'Choose a doctor' };
    case 'hospital':
      return draft.departmentIds[0] ? {} : { department: 'Choose a speciality' };
    case 'home_visit': {
      const problems = addressProblems(draft.collectAt);
      if (!problems.pincode && visitable !== true)
        problems.pincode =
          visitable === false
            ? "Our doctors don't make home visits at this PIN code yet"
            : 'Checking this PIN code. Try again in a moment.';
      if (!draft.doctorId) problems.doctor = 'Choose a doctor';
      return problems;
    }
    case 'lab_test':
      return draft.tests.length ? {} : { tests: 'Choose at least one test' };
    case 'home_sample': {
      const problems = collectionProblems(draft, serviceable);
      if (!draft.tests.length) problems.tests = 'Choose at least one test';
      return problems;
    }
  }
}

/** The home address, per field. */
function addressProblems(collectAt: BookingDraft['collectAt']): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const issue of collectAtSchema.safeParse(collectAt).error?.issues ?? [])
    problems[issue.path.join('.')] ??= issue.message;
  return problems;
}

/** A home collection, as the service or added to a doctor: where, whether we go there, the gender. */
function collectionProblems(
  draft: Pick<BookingDraft, 'gender' | 'collectAt'>,
  serviceable: boolean | undefined,
): Record<string, string> {
  const problems = addressProblems(draft.collectAt);
  if (!problems.pincode && serviceable !== true)
    problems.pincode =
      serviceable === false
        ? "We don't collect samples at this PIN code yet"
        : 'Checking this PIN code. Try again in a moment.';
  if (!draft.gender) problems.gender = 'Choose the gender';
  return problems;
}

/** What is still missing for the added service, when the patient said yes to one. */
export function addOnProblems(
  draft: Pick<BookingDraft, 'service' | 'addOn' | 'gender' | 'collectAt'>,
  /** Added tests collected at home: whether we collect at the PIN code (undefined: not known yet). */
  serviceable?: boolean,
): Record<string, string> {
  switch (chosenAddOn(draft)) {
    case 'lab': {
      const problems = addOnCollectedAtHome(draft) ? collectionProblems(draft, serviceable) : {};
      // With a doctor's home visit both use one address, each covering its own PIN codes: a PIN code
      // the doctors visit but we don't collect at is said of the collection, not of the address.
      if (draft.service === 'home_visit' && serviceable === false && problems.pincode) {
        problems.addOnPincode =
          "We don't collect samples at this PIN code yet. Choose the hospital lab, or answer No.";
        delete problems.pincode;
      }
      if (!draft.addOn.tests.length) problems.addOnTests = 'Choose at least one lab test, or answer No';
      return problems;
    }
    case 'doctor':
      return draft.addOn.doctorId ? {} : { addOnDoctor: 'Choose a doctor, or answer No' };
    default:
      return {};
  }
}
