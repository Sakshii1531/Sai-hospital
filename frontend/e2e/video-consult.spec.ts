import { expect, test } from '@playwright/test';
import { DOCTOR, pickFreeTime, signUpPatient } from './support';

test('a patient books a video consultation and pays for it', async ({ page }) => {
  await signUpPatient(page, 'Farah Sheikh');
  await page.goto('/video-consult/book');
  await expect(page).toHaveURL(/type=online/);
  await expect(page.getByRole('button', { name: /^Online consultation/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: new RegExp(`^${DOCTOR}`) }).click();
  // Tomorrow, so the test does not depend on how late in the day it runs.
  await page.getByRole('listbox', { name: 'Date' }).getByRole('option').nth(1).click();
  await pickFreeTime(page);
  await page.getByRole('textbox', { name: 'Symptoms' }).fill('Fever and sore throat for 3 days');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Saved as a draft that holds the slot until it is paid for.
  await expect(page).toHaveURL(/\/my-consultations\/[a-f0-9]{24}$/);
  await expect(page.getByRole('heading', { name: `Video consultation with ${DOCTOR}` })).toBeVisible();
  await expect(page.getByText('Saved as a draft. It is booked only after you pay.')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Fever and sore throat for 3 days');

  const consultUrl = page.url();
  await page.getByRole('button', { name: 'Pay ₹500 and confirm' }).click();
  await expect(page).toHaveURL(/\/pay\/gateway\//);
  await page.getByRole('button', { name: 'Pay ₹500', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(`Video consultation · ${DOCTOR}`);
  await page.getByRole('link', { name: 'View video consultations' }).click();
  await expect(page.getByRole('tab', { name: 'Upcoming' })).toHaveAttribute('aria-selected', 'true');
  const booked = page.locator(`a[href="${new URL(consultUrl).pathname}"]`);
  await expect(booked).toContainText(DOCTOR);
  await booked.click();

  // Now booked: no longer a draft, paid, and the patient may move or cancel it.
  await expect(page.getByText('Saved as a draft')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText(/₹500\s*· paid/);
  await expect(page.getByText('You can join from a few minutes before the start.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reschedule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});
