import { describe, expect, it } from 'vitest';

import {
  ADMIN_NOTIFICATIONS_PATH,
  adminNav,
  filterNav,
  findCurrentItem,
  navForPermissions,
  navItemAllowed,
  OPEN_ADMIN_PAGES,
} from './navigation';

const labels = (query: string) => filterNav(adminNav, query).map((i) => i.label);

describe('filterNav', () => {
  it('keeps everything for an empty query', () => {
    expect(filterNav(adminNav, '  ')).toHaveLength(adminNav.length);
  });
  it('matches labels, case-insensitively', () => {
    expect(labels('DOCT')).toEqual([
      'Doctors',
      'Departments',
      'My patients',
      'Appointments',
      'Live queue',
      'Video consultations',
      'Home visits',
    ]);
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
    const labels = navForPermissions(adminNav, ['appointments.view', 'appointments.manage']).map(
      (i) => i.label,
    );
    expect(labels).toEqual(["Doctors' patients", 'Appointments', 'Live queue']);
  });

  it('gives the reception the front desk and nothing else', () => {
    expect(navForPermissions(adminNav, ['front_desk.use']).map((i) => i.to)).toEqual(['/admin/front-desk']);
  });

  it("shows a doctor their own patients first; staff who see every appointment pick a doctor's", () => {
    const permissions = ['appointments.view'] as const;
    expect(navForPermissions(adminNav, permissions, { isDoctor: true })[0]).toMatchObject({
      to: '/admin/my-patients',
      label: 'My patients',
    });
    expect(navForPermissions(adminNav, permissions)[0]).toMatchObject({
      to: '/admin/my-patients',
      label: "Doctors' patients",
    });
    // A video-only role that isn't a doctor has no one's day to see
    expect(navForPermissions(adminNav, ['teleconsult.conduct']).map((i) => i.to)).not.toContain(
      '/admin/my-patients',
    );
  });

  it('gives a Super Admin (every permission) every section', () => {
    const every = [
      ...new Set(
        adminNav.flatMap((i) => (typeof i.permission === 'string' ? [i.permission] : (i.permission ?? []))),
      ),
    ];
    expect(navForPermissions(adminNav, every).map((i) => i.to)).toEqual(adminNav.map((i) => i.to));
  });

  it('gives a role without permissions nothing, and every admin item needs one', () => {
    expect(navForPermissions(adminNav, [])).toEqual([]);
    expect(adminNav.every((item) => item.permission)).toBe(true);
  });

  it("lets any one of an item's permissions open it (video consultations: staff or the doctor)", () => {
    const doctor = navForPermissions(adminNav, ['teleconsult.conduct']).map((i) => i.to);
    const staff = navForPermissions(adminNav, ['teleconsult.view']).map((i) => i.to);
    // A doctor's account also runs its own home visits.
    expect(doctor).toEqual(['/admin/consultations', '/admin/home-visits']);
    expect(staff).toEqual(['/admin/consultations']);
    expect(navForPermissions(adminNav, ['home_visits.view']).map((i) => i.to)).toEqual([
      '/admin/home-visits',
    ]);
    expect(
      navItemAllowed({ permission: ['teleconsult.view', 'teleconsult.conduct'] }, ['payments.view']),
    ).toBe(false);
    expect(navItemAllowed({}, [])).toBe(true);
  });

  it('guards pages under an item with its permission', () => {
    expect(findCurrentItem(adminNav, '/admin/home-collections/refunds')?.permission).toBe(
      'home_collection.view',
    );
    expect(findCurrentItem(adminNav, '/admin/roles')?.permission).toBe('users.view');
  });
});

describe('pages open to every staff account', () => {
  it('notifications: outside the sidebar, needing no permission', () => {
    expect(adminNav.some((i) => i.to === ADMIN_NOTIFICATIONS_PATH)).toBe(false);
    const item = findCurrentItem([...adminNav, ...OPEN_ADMIN_PAGES], ADMIN_NOTIFICATIONS_PATH);
    expect(item?.to).toBe(ADMIN_NOTIFICATIONS_PATH);
    expect(navItemAllowed(item!, [])).toBe(true);
  });
});
