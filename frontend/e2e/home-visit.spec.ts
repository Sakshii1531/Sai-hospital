import { expect, test } from '@playwright/test';
import { pickFreeTime, signUpPatient } from './support';

const HOME_DOCTOR = 'Dr. Ravi Shah';

test('a patient books a doctor home visit at their address, and pays', async ({ page }) => {
  await signUpPatient(page, 'Gopal Desai');
  await page.goto('/book-appointment?type=home');
  await expect(page.getByRole('button', { name: /^Home visit/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Enter the address for the visit')).toBeVisible();

  await page.getByRole('textbox', { name: 'House / flat no.' }).fill('Flat 4B');
  await page.getByRole('textbox', { name: 'Street' }).fill('MG Road');
  await page.getByRole('textbox', { name: 'Locality / area' }).fill('Camp');
  await page.getByRole('textbox', { name: 'City' }).fill('Pune');
  await page.getByRole('textbox', { name: 'PIN code' }).fill('411001');
  await expect(
    page.getByText('Our doctors make home visits at 411001. Pick any doctor below.'),
  ).toBeVisible();

  // Only doctors who make home visits are offered.
  await expect(page.getByRole('button', { name: /^Dr. Meera Iyer/ })).toHaveCount(0);
  await page.getByRole('button', { name: new RegExp(`^${HOME_DOCTOR}`) }).click();
  await page.getByRole('listbox', { name: 'Date' }).getByRole('option').nth(1).click();
  await pickFreeTime(page);
  await page.getByRole('textbox', { name: 'Symptoms' }).fill('Fever and weakness for 3 days');

  // ₹600 consultation plus the ₹400 home-visit fee, all paid online.
  await expect(page.getByRole('main')).toContainText(/Total, paid online now\s*₹1,000/);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(/\/pay\/home_visit\//);
  const bill = page.getByRole('list', { name: 'Bill' });
  await expect(bill).toContainText(`Consultation · ${HOME_DOCTOR}`);
  await expect(bill).toContainText('Home-visit fee');
  await page.getByRole('button', { name: 'Pay ₹1,000 now' }).click();
  await page.getByRole('button', { name: 'Pay ₹1,000', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();

  await page.goto('/my-home-visits');
  const visit = page.getByRole('link', {
    name: new RegExp(`^${HOME_DOCTOR} Booked .*Flat 4B, MG Road, Camp, Pune, 411001 HV-\\w+ · ₹1,000$`),
  });
  await expect(visit).toBeVisible();
  await visit.click();

  // Paid and booked: the patient holds the 4-digit code the doctor asks for at the door.
  await expect(page.getByRole('heading', { name: 'Home visit' })).toBeVisible();
  await expect(
    page.getByText('Your visit code. Tell it to the doctor at the door; never share it earlier.'),
  ).toBeVisible();
  await expect(page.getByText(/^\d{4}$/)).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Fever and weakness for 3 days');
  await expect(page.getByText('Paid ₹1,000')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel (full refund)' })).toBeVisible();
});
