import type { DiagnosticTest } from '@/types/api';

/** Enough of a test to tell: a basket may hold full catalogue entries or just these. */
type Chosen = { id: string; name: string } & Partial<Pick<DiagnosticTest, 'isPackage' | 'includes'>>;

/**
 * Why `test` can't be added next to what is chosen already, or undefined: a package and, on its
 * own, a test it already includes (the server refuses it too, so nobody pays twice).
 */
export function packageClash(chosen: Chosen[], test: Chosen): string | undefined {
  if (test.isPackage) {
    const inside = chosen.filter((c) => test.includes?.some((i) => i.id === c.id));
    if (inside.length)
      return `${test.name} already includes ${inside.map((c) => c.name).join(', ')}: remove ${inside.length === 1 ? 'it' : 'them'} first`;
    return undefined;
  }
  const pkg = chosen.find((c) => c.isPackage && c.includes?.some((i) => i.id === test.id));
  return pkg && `${test.name} is already part of ${pkg.name}`;
}
