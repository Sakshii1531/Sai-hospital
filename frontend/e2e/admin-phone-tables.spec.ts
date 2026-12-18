import { expect, test } from '@playwright/test';

import { DOCTOR, signInAdmin } from './support';

const SECTIONS = [
  '',
  'front-desk',
  'appointments',
  'queue',
  'consultations',
  'home-visits',
  'home-visits/settings',
  'lab-queue',
  'lab-orders',
  'diagnostics',
  'home-collections',
  'home-collections/samples',
  'home-collections/reports',
  'home-collections/technicians',
  'home-collections/refunds',
  'home-collections/settings',
  'patients',
  'members',
  'memberships',
  'support',
  'payments',
  'reports',
  'announcements',
  'banners',
  'blogs',
  'blogs/new',
  'about',
  'reviews',
  'faqs',
  'newsletter',
  'doctors',
  'departments',
  'branches',
  'users',
  'roles',
  'notifications',
  'notification-log',
  'settings',
];

/** The admin panel's lists on a phone: short rows, the rest behind "View", nothing cut off sideways. */
test.describe('admin sections on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('a row opens and closes its remaining details', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/doctors');
    await expect(page.getByRole('columnheader')).toHaveText(['Doctor', 'Details']);
    const row = page.getByRole('row', { name: new RegExp(DOCTOR) });
    await expect(page.getByRole('term')).toHaveCount(0);
    await row.getByRole('button', { name: 'View' }).click();
    await expect(page.getByRole('term').first()).toBeVisible();
    await row.getByRole('button', { name: 'Hide' }).click();
    await expect(page.getByRole('term')).toHaveCount(0);
  });

  test('no section is wider than the screen', async ({ page }) => {
    test.setTimeout(180_000);
    await signInAdmin(page);
    for (const section of SECTIONS) {
      await page.goto(`/admin/${section}`);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      const width = await page.evaluate<number>('document.documentElement.scrollWidth');
      expect(width, `/admin/${section}`).toBeLessThanOrEqual(360);
    }
  });
});
