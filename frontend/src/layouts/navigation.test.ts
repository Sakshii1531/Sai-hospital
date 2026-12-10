import { describe, expect, it } from 'vitest';

import { adminNav, filterNav, findCurrentItem, navForPermissions } from './navigation';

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

describe('navForPermissions', () => {
  it("keeps only the sections a role's permissions allow", () => {
    const labels = navForPermissions(adminNav, ['appointments.view', 'appointments.manage']).map((i) => i.label);
    expect(labels).toEqual(['Appointments', 'Live queue']);
  });

  it('gives a role without permissions nothing, and every admin item needs one', () => {
    expect(navForPermissions(adminNav, [])).toEqual([]);
    expect(adminNav.every((item) => item.permission)).toBe(true);
  });

  it('guards pages under an item with its permission', () => {
    expect(findCurrentItem(adminNav, '/admin/home-collections/refunds')?.permission).toBe('home_collection.view');
    expect(findCurrentItem(adminNav, '/admin/roles')?.permission).toBe('users.view');
  });
});
