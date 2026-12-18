import { bookableDate } from '@/features/appointments';
import { newEventId } from '@/features/home-collection';
import type { CollectionWindow } from '@/features/lab-orders';
import type { LeadService, LeadStep, SaveLeadInput } from '@/features/leads';
import { draftFromState } from '@/features/teleconsult';
import { BOOKING_DRAFT_KEY } from '@/lib/booking-draft';
import { hospitalToday } from '@/lib/hospital-date';
import { birthDate, personName, phoneNumber, pincodeText } from '@/lib/schemas';
import type { DiagnosticTest, Schemas } from '@/types/api';

import { EMPTY_PATIENT, type PatientFields } from './intake';

export type Gender = NonNullable<Schemas['FamilyMember']['gender']>;
export type Relation = Schemas['FamilyMember']['relation'];
/** What the form needs to show about a chosen test. */
export type PickedTest = Pick<DiagnosticTest, 'id' | 'name' | 'price' | 'fastingHours' | 'isPackage'> & {
  includes?: Array<{ id: string; name: string }>;
};

export const STEPS = ['Patient details', 'Service', 'Date & time', 'Membership & pay'] as const;
const LEAD_STEPS: LeadStep[] = ['details', 'service', 'schedule', 'membership'];

/** Everything chosen so far. Kept for this tab, so a reload or signing in loses nothing. */
export interface BookingDraft {
  /** One run through the form: the hospital sees it as one unfinished booking. */
  sessionId: string;
  /** The link that opened the form, so its choices are applied once and not again on a reload. */
  from: string;
  step: number;
  patient: PatientFields;
  /** The signed-in patient's own details (or a family member's) were filled in already. */
  prefilled: boolean;
  /** A link asked for this family member. */
  memberId: string;
  /** When the name is not the account holder's: "self" (it is, spelled differently) or who they are. */
  relation: '' | 'self' | Relation;
  service: '' | LeadService;
  /** Fixed with the doctor or tests, so it can't move under them when the location arrives late. */
  branchId: string;
  departmentIds: string[];
  doctorId: string;
  tests: PickedTest[];
  gender: '' | Gender;
  collectAt: { pincode: string; houseNo: string; street: string; locality: string; city: string };
  date: string;
  time: string;
  collectionWindow: CollectionWindow | '';
  /** A video booking that replaces one whose time to pay ran out. */
  replacesId: string;
  concerns: string;
}

export const emptyDraft = (): BookingDraft => ({
  sessionId: newEventId(),
  from: '',
  step: 0,
  patient: EMPTY_PATIENT,
  prefilled: false,
  memberId: '',
  relation: '',
  service: '',
  branchId: '',
  departmentIds: [],
  doctorId: '',
  tests: [],
  gender: '',
  collectAt: { pincode: '', houseNo: '', street: '', locality: '', city: '' },
  date: hospitalToday(),
  time: '',
  collectionWindow: '',
  replacesId: '',
  concerns: '',
});

const isService = (value: string | null): value is LeadService =>
  value !== null && ['doctor', 'video', 'hospital', 'lab_test', 'home_sample'].includes(value);

/** What a link to the form asks for: a doctor, a service, a day, a family member. */
function fromLink(draft: BookingDraft, search: URLSearchParams, state: unknown): BookingDraft {
  const rebook = draftFromState(state);
  const from = `${search.toString()}|${rebook?.id ?? ''}`;
  if (from === draft.from) return draft;
  const asked = search.get('service');
  const online = search.get('type') === 'online';
  const doctorId = search.get('doctorId') ?? '';
  const departmentId = search.get('departmentId');
  const service = isService(asked) ? asked : online ? 'video' : doctorId || departmentId ? 'doctor' : '';
  const memberId = rebook?.familyMemberId ?? search.get('familyMemberId') ?? '';
  // "Book appointment" in the menu: carry on where they were.
  if (!service && !memberId && !search.get('date')) return { ...draft, from };
  return {
    ...draft,
    from,
    step: 0,
    ...(memberId && { memberId, prefilled: false }),
    ...(service && {
      service,
      doctorId,
      branchId: search.get('branchId') ?? '',
      departmentIds: departmentId ? [departmentId] : [],
      tests: [],
    }),
    date: bookableDate(search.get('date')),
    time: '',
    replacesId: rebook?.id ?? '',
    concerns: rebook?.concerns ?? '',
    ...(rebook && { patient: { ...draft.patient, illness: rebook.symptoms.slice(0, 500) } }),
  };
}

export function loadDraft(search: URLSearchParams, state: unknown): BookingDraft {
  let saved: Partial<BookingDraft> = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(BOOKING_DRAFT_KEY) ?? '{}') as Partial<BookingDraft>;
  } catch {
    // Unreadable or storage switched off: start afresh.
  }
  const draft = { ...emptyDraft(), ...saved };
  // Left open overnight: that day is over.
  if (draft.date < hospitalToday()) Object.assign(draft, { date: hospitalToday(), time: '' });
  return fromLink(draft, search, state);
}

export function storeDraft(draft: BookingDraft) {
  try {
    sessionStorage.setItem(BOOKING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or switched off: the form still works until the page is left.
  }
}

/** Picks made for one service mean nothing for another, except those both use. */
export function changeService(draft: BookingDraft, service: BookingDraft['service']): Partial<BookingDraft> {
  const isDoctor = (s: BookingDraft['service']) => s === 'doctor' || s === 'hospital';
  return {
    service,
    doctorId: '',
    time: '',
    collectionWindow: '',
    tests: [],
    replacesId: '',
    ...(!(isDoctor(draft.service) && isDoctor(service)) && { departmentIds: [], branchId: '' }),
  };
}

/**
 * What the hospital sees if the visitor stops here, or null until there is a name and a phone
 * number to reach them on. Only what belongs to the chosen service, and only valid values: a
 * half-typed field must not lose the rest.
 */
export function leadFrom(draft: BookingDraft, branchId: string): SaveLeadInput | null {
  const { patient: p, service } = draft;
  const name = personName.safeParse(p.name);
  const phone = phoneNumber.safeParse(p.phone);
  if (!name.success || !phone.success) return null;
  const text = (key: 'fatherName' | 'address' | 'illness', max: number) => {
    const value = p[key].trim().slice(0, max);
    return value ? { [key]: value } : {};
  };
  const atBranch = service === 'doctor' || service === 'hospital' || service === 'lab_test';
  const withTests = service === 'lab_test' || service === 'home_sample';
  const departmentId = draft.departmentIds[0];
  return {
    sessionId: draft.sessionId,
    step: LEAD_STEPS[draft.step] ?? 'details',
    name: name.data,
    phone: phone.data,
    ...text('fatherName', 100),
    ...(p.age !== '' && Number(p.age) <= 130 && { age: Number(p.age) }),
    ...(birthDate.safeParse(p.dateOfBirth).success && { dateOfBirth: p.dateOfBirth }),
    ...text('address', 300),
    ...text('illness', 500),
    ...(service && { serviceType: service }),
    ...(!withTests && draft.doctorId && { doctorId: draft.doctorId }),
    ...(!withTests && departmentId && { departmentId }),
    ...(atBranch && branchId && { branchId }),
    ...(withTests && draft.tests.length > 0 && { testIds: draft.tests.map((t) => t.id) }),
    ...(service === 'home_sample' &&
      pincodeText.safeParse(draft.collectAt.pincode).success && { pincode: draft.collectAt.pincode }),
    ...(draft.step >= 2 && draft.date && { date: draft.date }),
    ...(draft.time && { time: draft.time }),
  };
}

export const needsFasting = (draft: Pick<BookingDraft, 'tests'>) =>
  draft.tests.some((t) => (t.fastingHours ?? 0) > 0);
