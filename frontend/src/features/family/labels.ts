import type { Schemas } from '@/types/api';

type Relation = Schemas['FamilyMember']['relation'];
type Gender = NonNullable<Schemas['FamilyMember']['gender']>;

export const RELATION_LABEL: Record<Relation, string> = {
  spouse: 'Spouse',
  child: 'Child',
  parent: 'Parent',
  sibling: 'Sibling',
  grandparent: 'Grandparent',
  other: 'Other',
};

export const RELATION_OPTIONS = (Object.keys(RELATION_LABEL) as Relation[]).map((value) => ({
  value,
  label: RELATION_LABEL[value],
}));

export const GENDER_OPTIONS: Array<{ value: Gender; label: string }> = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
];

/** "Aarav (Child)" */
export const forMemberLabel = (m: { name: string; relation: Relation }) =>
  `${m.name} (${RELATION_LABEL[m.relation]})`;

/** Age in whole years from a "YYYY-MM-DD" birth date. */
export function ageFrom(dateOfBirth: string, today = new Date()) {
  const [y, m, d] = dateOfBirth.split('-').map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return age;
}
