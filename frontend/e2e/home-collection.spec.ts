import { expect, test, type Page } from '@playwright/test';
import { signUpPatient } from './support';

/** Walks the home-collection wizard up to the review step, for one CBC at the seeded PIN code. */
async function fillWizard(page: Page) {
  await page.goto('/home-collection/book');
  await page.getByRole('checkbox', { name: /Complete Blood Count/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  // Patient: "Me" is chosen; the profile has no gender or birth date yet.
  await page.getByRole('combobox', { name: 'Gender' }).selectOption('female');
  await page.getByRole('combobox', { name: 'Day' }).selectOption('5');
  await page.getByRole('combobox', { name: 'Month' }).selectOption({ label: 'May' });
  await page.getByRole('combobox', { name: 'Year' }).selectOption('1990');
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByRole('textbox', { name: 'PIN code' }).fill('411001');
  await page.getByRole('textbox', { name: 'House / flat no.' }).fill('Flat 4B');
  await page.getByRole('textbox', { name: 'Street' }).fill('MG Road');
  await page.getByRole('textbox', { name: 'Locality / area' }).fill('Camp');
  await page.getByRole('textbox', { name: 'City' }).fill('Pune');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Preparation: Continue stays off until the instructions are acknowledged.
  const next = page.getByRole('button', { name: 'Continue' });
  await expect(next).toBeDisabled();
  await page.getByRole('checkbox', { name: /I have read these instructions/ }).check();
  await next.click();

  const times = page.getByRole('radiogroup', { name: 'Collection time' });
  await times.getByRole('radio').and(page.locator(':enabled')).first().check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Review your booking' })).toBeVisible();
}

test('a patient books a home sample collection and pays online', async ({ page }) => {
  await signUpPatient(page, 'Nisha Kulkarni');
  await fillWizard(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();

  // CBC ₹400 plus the ₹100 collection charge.
  await expect(page.getByRole('main')).toContainText(/Total\s*₹500/);
  await page.getByRole('button', { name: 'Pay ₹500 now' }).click();
  await expect(page).toHaveURL(/\/pay\/gateway\//);
  await page.getByRole('button', { name: 'Pay ₹500', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await expect(page.getByText(/^Home collection HC-/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Download invoice/ })).toBeVisible();

  await page.getByRole('link', { name: 'View my home collections' }).click();
  await expect(page).toHaveURL(/\/my-home-collections/);
  await expect(page.getByRole('main')).toContainText('Complete Blood Count');
});

test('a patient books a home collection to pay the technician in cash', async ({ page }) => {
  await signUpPatient(page, 'Prakash Joshi');
  await fillWizard(page);
  await page.getByRole('radio', { name: /Pay on collection/ }).check();
  await page.getByRole('textbox', { name: /Notes for the technician/ }).fill('Ring the bell twice');
  await page.getByRole('button', { name: /Confirm|Book/ }).click();

  await expect(page).not.toHaveURL(/\/pay\//);
  await page.goto('/my-home-collections');
  await expect(page.getByRole('main')).toContainText('Complete Blood Count');
});
