import { describe, expect, it } from 'vitest';

import { packageClash } from './packages';

const cbc = { id: 'cbc', name: 'CBC' };
const lipid = { id: 'lipid', name: 'Lipid profile' };
const pkg = {
  id: 'pkg',
  name: 'Full body check-up',
  isPackage: true,
  includes: [
    { id: 'cbc', name: 'CBC', code: 'CBC' },
    { id: 'lipid', name: 'Lipid profile', code: 'LIPID' },
  ],
};

describe('packageClash', () => {
  it('refuses a test that is already part of a chosen package', () => {
    expect(packageClash([pkg], cbc)).toBe('CBC is already part of Full body check-up');
  });
  it('refuses a package whose tests are already chosen on their own', () => {
    expect(packageClash([cbc, lipid], pkg)).toMatch(/already includes CBC, Lipid profile: remove them first/);
  });
  it('allows everything else', () => {
    expect(packageClash([cbc], lipid)).toBeUndefined();
    expect(packageClash([], pkg)).toBeUndefined();
  });
});
