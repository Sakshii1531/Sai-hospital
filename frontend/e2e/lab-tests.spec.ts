import { expect, test } from '@playwright/test';
import { hospitalDate, signUpPatient, pickDay } from './support';

test('a patient books lab tests to give the sample at the hospital, and pays', async ({ page }) => {
  await signUpPatient(page, 'Leela Menon');
  await page.goto('/order-tests');
  await expect(page.getByRole('heading', { name: 'Lab tests' })).toBeVisible();

  const cbc = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Complete Blood Count' }) });
  await cbc.getByRole('button', { name: 'Add test' }).click();
  await expect(cbc.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('1 test selected')).toBeVisible();
  await page.getByRole('button', { name: 'Book lab tests' }).click();

  await page
    .getByRole('dialog', { name: 'How would you like to give your sample?' })
    .getByRole('button', { name: /^Visit the hospital/ })
    .click();
  const form = page.getByRole('dialog', { name: 'Book lab tests' });
  await form.getByRole('button', { name: /^Visit date/ }).click();
  await pickDay(form.getByRole('dialog', { name: 'Visit date' }), hospitalDate(1));
  await expect(form.getByRole('checkbox', { name: /^Complete Blood Count/ })).toBeChecked();
  // A second test from the same form: ₹400 + ₹600.
  await form.getByRole('checkbox', { name: /^Thyroid Profile/ }).check();
  await expect(form).toContainText(/2 tests.*₹1,000/);
  await form.getByText('Morning, fasting').click();
  await expect(form.getByRole('radio', { name: /^Morning, fasting/ })).toBeChecked();
  await form.getByRole('button', { name: 'Book tests' }).click();

  // Held unpaid for 15 minutes, with an offer to add a doctor visit to the same bill.
  await expect(page).toHaveURL(/\/order-tests\/[a-f0-9]{24}\/doctor$/);
  await expect(page.getByRole('heading', { name: /^Tests held for 15 mins/ })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('2 lab tests · Sai Hospital Main');
  await expect(page.getByRole('main')).toContainText(/₹1,000 · LAB-\d{6}-[A-F0-9]{6}/);
  await page.getByRole('button', { name: 'No, continue to payment' }).click();
  await expect(page).toHaveURL(/\/pay\/lab_order\//);
  await expect(page.getByRole('heading', { name: /^Pay by .* to confirm your booking$/ })).toBeVisible();
  const bill = page.getByRole('list', { name: 'Bill' });
  await expect(bill).toContainText('Complete Blood Count');
  await expect(bill).toContainText('Thyroid Profile');
  await page.getByRole('button', { name: 'Pay ₹1,000 now' }).click();
  await page.getByRole('button', { name: 'Pay ₹1,000', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(/Lab order LAB-\d{6}-[A-F0-9]{6} · 2 tests/);
  await page.getByRole('link', { name: 'View my reports' }).click();
  await expect(page.getByRole('heading', { name: 'Lab orders & reports' })).toBeVisible();
  const order = page.getByRole('article').filter({ hasText: 'Complete Blood Count + 1 more' });
  await expect(order.getByRole('list', { name: 'Progress: Ordered' })).toBeVisible();
  await expect(order.getByRole('region', { name: 'Reports' })).toContainText(
    'Your report will appear here once it is ready',
  );
  await expect(order.getByRole('button', { name: /^Download invoice INV\// })).toBeVisible();
  await expect(order.getByRole('button', { name: /^Show the QR code of LAB-/ })).toBeVisible();
});
