import { expect, test } from '@playwright/test';
import {
  DOCTOR,
  fillPatientDetails,
  nextStep,
  payWithoutMembership,
  pickFreeTime,
  signUpPatient,
  hospitalDate,
  pickDay,
} from './support';

test('a patient books a video consultation and pays for it', async ({ page }) => {
  await signUpPatient(page, 'Farah Sheikh');
  await page.goto('/video-consult/book');
  await expect(page).toHaveURL(/type=online/);
  await fillPatientDetails(page, { illness: 'Fever and sore throat for 3 days' });
  await expect(page.getByRole('combobox', { name: 'Service type' })).toHaveValue('video');

  await page.getByRole('button', { name: new RegExp(`^${DOCTOR}`) }).click();
  await nextStep(page);
  // Tomorrow, so the test does not depend on how late in the day it runs.
  await pickDay(page.getByRole('main'), hospitalDate(1));
  await pickFreeTime(page);
  await nextStep(page);
  await payWithoutMembership(page);

  // Straight to the payment; the slot is held meanwhile.
  await expect(page).toHaveURL(/\/pay\/appointment\//);
  await page.getByRole('button', { name: 'Pay ₹500 now' }).click();
  await expect(page).toHaveURL(/\/pay\/gateway\//);
  await page.getByRole('button', { name: 'Pay ₹500', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(`Video consultation · ${DOCTOR}`);
  await page.getByRole('link', { name: 'View video consultations' }).click();
  await expect(page.getByRole('tab', { name: 'Upcoming' })).toHaveAttribute('aria-selected', 'true');
  const booked = page.locator('a[href^="/my-consultations/"]').first();
  await expect(booked).toContainText(DOCTOR);
  await booked.click();
  await expect(page.getByRole('main')).toContainText('Fever and sore throat for 3 days');

  // Now booked: no longer a draft, paid, and the patient may move or cancel it.
  await expect(page.getByText('Saved as a draft')).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText(/₹500\s*· paid/);
  await expect(page.getByText('You can join from a few minutes before the start.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reschedule' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
});
