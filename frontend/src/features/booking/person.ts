import type { FamilyMember } from '@/features/family';

import type { BookingDraft, Relation } from './draft';
import { sameName } from './intake';

/** Who a booking is for, as the account sees it. */
export type Person =
  | { kind: 'self' }
  | { kind: 'member'; member: FamilyMember }
  /** Added to the family when the booking is made. */
  | { kind: 'new'; relation: Relation }
  /** The name is nobody the account knows: the patient has to say who it is. */
  | { kind: 'unknown' };

export function whoIsIt(
  { patient, relation }: Pick<BookingDraft, 'patient' | 'relation'>,
  accountName: string,
  family: FamilyMember[],
): Person {
  if (sameName(patient.name, accountName)) return { kind: 'self' };
  const member = family.find((m) => sameName(m.name, patient.name));
  if (member) return { kind: 'member', member };
  if (relation === 'self') return { kind: 'self' };
  return relation ? { kind: 'new', relation } : { kind: 'unknown' };
}
