import { describe, expect, it } from 'vitest';

import { adminNav, filterNav, findCurrentItem, navForPermissions, navItemAllowed } from './navigation';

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

  it('gives the reception the front desk and nothing else', () => {
    expect(navForPermissions(adminNav, ['front_desk.use']).map((i) => i.to)).toEqual(['/admin/front-desk']);
  });

  it('shows a doctor their own patients first, and nobody else', () => {
    const permissions = ['appointments.view'] as const;
    expect(navForPermissions(adminNav, permissions, { isDoctor: true })[0]?.to).toBe('/admin/my-patients');
    expect(navForPermissions(adminNav, permissions).map((i) => i.to)).not.toContain('/admin/my-patients');
  });

  it('gives a role without permissions nothing, and every admin item needs one', () => {
    expect(navForPermissions(adminNav, [])).toEqual([]);
    expect(adminNav.every((item) => item.permission)).toBe(true);
  });

  it('lets any one of an item\'s permissions open it (video consultations: staff or the doctor)', () => {
    const doctor = navForPermissions(adminNav, ['teleconsult.conduct']).map((i) => i.to);
    const staff = navForPermissions(adminNav, ['teleconsult.view']).map((i) => i.to);
    expect(doctor).toEqual(['/admin/consultations']);
    expect(staff).toEqual(['/admin/consultations']);
    expect(navItemAllowed({ permission: ['teleconsult.view', 'teleconsult.conduct'] }, ['payments.view'])).toBe(false);
    expect(navItemAllowed({}, [])).toBe(true);
  });

  it('guards pages under an item with its permission', () => {
    expect(findCurrentItem(adminNav, '/admin/home-collections/refunds')?.permission).toBe('home_collection.view');
    expect(findCurrentItem(adminNav, '/admin/roles')?.permission).toBe('users.view');
  });
});
