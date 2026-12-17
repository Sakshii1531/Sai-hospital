import { expect, test, type Page } from '@playwright/test';

import { DOCTOR, hospitalDate, pickFreeTime, seeded, signUpPatient } from './support';

test('a new patient signs up, books a doctor, pays online and sees the visit', async ({ page }) => {
  const { branchId, departmentId, doctorId } = await seeded();
  await signUpPatient(page, 'Asha Rao');

  // "Book visit" on a doctor's card opens the booking with the doctor chosen; tomorrow is bookable.
  const date = hospitalDate(1);
  await page.goto(
    `/book-appointment?branchId=${branchId}&departmentId=${departmentId}&doctorId=${doctorId}&date=${date}`,
  );
  await expect(page.getByRole('button', { name: new RegExp(DOCTOR), pressed: true })).toBeVisible();
  const time = await pickFreeTime(page);

  const booked = page.waitForResponse(
    (res) => res.url().endsWith('/api/v1/appointments') && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  const appointment = (await (await booked).json()).data as { id: string; status: string; fee: number };
  expect((await booked).status()).toBe(201);
  expect(appointment.status).toBe('pending_payment');

  // The slot is held while they pay; lab tests too? Not this time: on to the bill.
  await expect(page.getByRole('heading', { name: /Slot held for 15 mins/ })).toBeVisible();
  await expect(page.getByText(`${DOCTOR} · Sai Hospital Main`)).toBeVisible();
  await expect(page.getByText(new RegExp(`${time} · ₹\\s?500`))).toBeVisible();
  await page.getByRole('button', { name: 'No, continue to payment' }).click();
  await page.getByRole('button', { name: /^Pay ₹\s?500 now$/ }).click();

  // The built-in test gateway (no Razorpay keys on the e2e API).
  await expect(page).toHaveURL(/\/pay\/gateway\//);
  await page.getByRole('button', { name: /^Pay ₹\s?500$/ }).click();
  await expect(page).toHaveURL(/\/pay\/result\//);
  await expect(page.getByText('Payment successful')).toBeVisible();

  // The visit is confirmed and listed.
  await page.goto('/my-appointments');
  await expect(page.getByText(DOCTOR).filter({ visible: true }).first()).toBeVisible();
  const status = await page.request.get(`/api/v1/appointments/${appointment.id}`, {
    headers: { authorization: `Bearer ${await accessToken(page)}` },
  });
  expect(status.status()).toBe(200);
  expect((await status.json()).data).toMatchObject({
    id: appointment.id,
    status: 'booked',
    paymentStatus: 'paid',
  });
});

test('a failed payment leaves the booking unpaid and lets the patient try again', async ({ page }) => {
  const { branchId, departmentId, doctorId } = await seeded();
  await signUpPatient(page, 'Ravi Kumar');
  await page.goto(
    `/book-appointment?branchId=${branchId}&departmentId=${departmentId}&doctorId=${doctorId}&date=${hospitalDate(2)}`,
  );
  await pickFreeTime(page);
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await page.getByRole('button', { name: 'No, continue to payment' }).click();
  await page.getByRole('button', { name: /^Pay ₹\s?500 now$/ }).click();
  await page.getByRole('button', { name: 'Simulate a failed payment' }).click();
  await expect(page).toHaveURL(/\/pay\/result\//);
  await expect(page.getByText('Payment failed')).toBeVisible();

  // "Try again" goes back to the bill, and this time it goes through.
  await page.getByRole('link', { name: 'Try again' }).click();
  await page.getByRole('button', { name: /^Pay ₹\s?500 now$/ }).click();
  await page.getByRole('button', { name: /^Pay ₹\s?500$/ }).click();
  await expect(page.getByText('Payment successful')).toBeVisible();
});

/** The signed-in patient's access token, as the app holds it (for checking the API directly). */
async function accessToken(page: Page) {
  const refreshed = await page.request.post('/api/v1/auth/refresh');
  expect(refreshed.status()).toBe(200);
  return (await refreshed.json()).data.accessToken as string;
}
