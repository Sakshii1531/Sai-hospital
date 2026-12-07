import { describe, expect, it } from 'vitest';

import { adminNav, filterNav } from './navigation';

const labels = (query: string) => filterNav(adminNav, query).map((i) => i.label);

describe('filterNav', () => {
  it('keeps everything for an empty query', () => {
    expect(filterNav(adminNav, '  ')).toHaveLength(adminNav.length);
  });
  it('matches labels, case-insensitively', () => {
    expect(labels('DOCT')).toEqual(['Doctors']);
  });
  it('matches section names', () => {
    expect(labels('finance')).toEqual(['Payments', 'Reports']);
  });
  it('matches keywords', () => {
    expect(labels('revenue')).toEqual(['Payments']);
    expect(labels('benefits')).toEqual(['Membership plans']);
  });
  it('needs every word, in any order', () => {
    expect(labels('plans membership')).toEqual(['Membership plans']);
    expect(labels('doctors revenue')).toEqual([]);
  });
});
