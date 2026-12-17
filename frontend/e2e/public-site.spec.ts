import { expect, test } from '@playwright/test';

import { DOCTOR, newMobile } from './support';

test.describe('website visitor', () => {
  test('opens the home page and the doctors list without an account', async ({ page }) => {
    const failed: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 500) failed.push(`${res.status()} ${res.url()}`);
    });
    await page.goto('/');
    await expect(page).toHaveTitle(/.+/);
    await page.goto('/doctors');
    await expect(page.getByText(DOCTOR).filter({ visible: true }).first()).toBeVisible();
    expect(failed, 'API errors while browsing').toEqual([]);
  });

  test('is sent to sign in for a patient page', async ({ page }) => {
    await page.goto('/my-appointments');
    await expect(page).toHaveURL(/\/login/);
  });

  test('sees why a code is wrong', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Mobile number').fill(newMobile());
    await page.getByRole('button', { name: 'Get code' }).click();
    const code = page.getByLabel('6-digit code');
    await code.fill('000000');
    await expect(page.getByText(/That code isn't right\. \d tries left\./)).toBeVisible();
    await expect(code).toHaveAttribute('aria-invalid', 'true');
    // Cleared for another try, and still on the sign-in page.
    await expect(code).toHaveValue('');
    await expect(page).toHaveURL(/\/login/);
  });

  test('cannot open the admin panel', async ({ page }) => {
    await page.goto('/admin/appointments');
    await expect(page).toHaveURL(/\/admin\/login/);
  });
});
