import type { DiagnosticTest } from '@/types/api';

/** The tests picked on the Lab tests page, kept for the tab's session. */
const BASKET_KEY = 'lab-test-basket';

export function readBasket(): DiagnosticTest[] {
  try {
    return JSON.parse(sessionStorage.getItem(BASKET_KEY) ?? '[]') as DiagnosticTest[];
  } catch {
    return [];
  }
}

export const saveBasket = (tests: DiagnosticTest[]) =>
  sessionStorage.setItem(BASKET_KEY, JSON.stringify(tests));

/** Opens the Lab tests page straight at "how would you like to give your sample?". */
export interface OrderTestsState {
  order: true;
  /** Who the tests are for, when it is a family member. */
  familyMemberId?: string;
}
export const orderTestsState = (state: unknown) =>
  (state as OrderTestsState | null)?.order ? (state as OrderTestsState) : null;
