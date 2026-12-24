import { expect, test } from '@playwright/test';
import {
  fillPatientDetails,
  hospitalDate,
  nextStep,
  payWithoutMembership,
  pickDay,
  pickFreeTime,
  signUpPatient,
} from './support';

const HOME_DOCTOR = 'Dr. Ravi Shah';

test('a patient books a doctor home visit at their address, and pays', async ({ page }) => {
  const { mobile } = await signUpPatient(page, 'Gopal Desai');
  await page.goto('/book-appointment?type=home');
  await fillPatientDetails(page, { mobile, illness: 'Fever and weakness for 3 days' });
  await expect(page.getByRole('combobox', { name: 'Service type' })).toHaveValue('home_visit');

  // The PIN code first: the rest of the address is asked for where doctors do visit.
  await page.getByRole('textbox', { name: 'PIN code' }).fill('411001');
  await expect(page.getByText('Doctors from Sai Hospital Main visit here')).toBeVisible();
  await page.getByRole('textbox', { name: 'House / flat no.' }).fill('Flat 4B');
  await page.getByRole('textbox', { name: 'Street' }).fill('MG Road');
  await page.getByRole('textbox', { name: 'Locality / area' }).fill('Camp');
  await page.getByRole('textbox', { name: 'City' }).fill('Pune');

  // Only doctors who make home visits are offered.
  await expect(page.getByRole('button', { name: /^Dr. Meera Iyer/ })).toHaveCount(0);
  await page.getByRole('button', { name: new RegExp(`^${HOME_DOCTOR}`) }).click();
  await nextStep(page);
  await pickDay(page.getByRole('main'), hospitalDate(1));
  await pickFreeTime(page);
  await nextStep(page);

  // ₹600 consultation plus the ₹400 home-visit fee, all paid online.
  await expect(page.getByRole('list', { name: 'Price' })).toContainText(/Total to pay\s*₹1,000/);
  await payWithoutMembership(page);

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
