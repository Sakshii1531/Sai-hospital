import { expect, test, type Page } from '@playwright/test';

import {
  asAdmin,
  asPatient,
  DOCTOR,
  fillPatientDetails,
  hospitalDate,
  leadsOf,
  newMobile,
  nextStep,
  OTP,
  patientToken,
  payOnline,
  payWithoutMembership,
  pickFreeTime,
  seeded,
  signUpPatient,
  tokenOf,
  uniqueName,
  pickBirthDate,
  pickDay,
} from './support';

const pay = async (page: Page, amount: string) => {
  await page.getByRole('button', { name: `Pay ${amount} now` }).click();
  // The built-in test gateway (no Razorpay keys on the e2e API).
  await expect(page).toHaveURL(/\/pay\/gateway\//);
};
/** "Book visit" on a doctor's card opens the form with the doctor chosen. */
const doctorLink = async (days: number) => {
  const { branchId, departmentId, doctorId } = await seeded();
  return `/book-appointment?branchId=${branchId}&departmentId=${departmentId}&doctorId=${doctorId}&date=${hospitalDate(days)}`;
};

test('a visitor books a doctor: details, time, code, payment; the hospital sees each step', async ({
  page,
}) => {
  const mobile = newMobile();
  const name = uniqueName('Asha');
  await page.goto(await doctorLink(1));

  // Nothing to go on with until the patient is described.
  await nextStep(page);
  await expect(page.getByText('Enter the age, or the date of birth')).toBeVisible();

  // The date of birth gives the age, and an age gives the year.
  await page.getByRole('textbox', { name: 'Age' }).fill('20');
  await expect(page.getByRole('button', { name: /^Date of birth/ })).toContainText(
    String(Number(hospitalDate().slice(0, 4)) - 20),
  );
  await pickBirthDate(page, '1990-01-01');
  await expect(page.getByRole('textbox', { name: 'Age' })).toHaveValue(
    String(Number(hospitalDate().slice(0, 4)) - 1990),
  );

  await fillPatientDetails(page, { name, mobile });
  await expect(page.getByRole('combobox', { name: 'Service type' })).toHaveValue('doctor');
  await expect.poll(async () => (await leadsOf(mobile))[0]?.status).toBe('in_progress');

  await expect(page.getByRole('button', { name: new RegExp(DOCTOR), pressed: true })).toBeVisible();
  await nextStep(page);
  const time = await pickFreeTime(page);
  await nextStep(page);

  // Their number, checked by a texted code; a new number makes the account.
  await expect(page.getByLabel('Mobile number')).toHaveValue(mobile);
  await page.getByRole('button', { name: 'Get code' }).click();
  await page.getByLabel('6-digit code').fill(OTP);
  await expect(page.getByLabel('Full name')).toHaveValue(name);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();

  // Back at the form, with everything kept.
  await expect(page.getByRole('heading', { name: 'Your booking' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(time);
  await expect(page.getByRole('list', { name: 'Price' })).toContainText(/Total to pay\s*₹500/);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText('Choose yes or no')).toBeVisible();

  const booked = page.waitForResponse(
    (res) => res.url().endsWith('/api/v1/appointments') && res.request().method() === 'POST',
  );
  await payWithoutMembership(page);
  expect((await booked).status()).toBe(201);
  const { data } = (await (await booked).json()) as { data: { status: string; intake: object } };
  expect(data).toMatchObject({
    status: 'pending_payment',
    intake: { name, fatherName: 'Mohan Rao', age: 34, illness: 'Fever for 3 days' },
  });
  expect((await leadsOf(mobile))[0]).toMatchObject({ status: 'payment_pending', step: 'payment' });

  await pay(page, '₹500');
  await page.getByRole('button', { name: /^Pay ₹\s?500$/ }).click();
  await expect(page.getByText('Payment successful')).toBeVisible();

  // Paid: no longer an unfinished booking.
  await expect.poll(async () => (await leadsOf(mobile)).map((l) => l.status)).toEqual(['converted']);
  await page.goto('/my-appointments');
  await expect(page.getByText(DOCTOR).filter({ visible: true }).first()).toBeVisible();
  // A new booking starts with an empty form, with what the account knows.
  await page.goto('/book-appointment');
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(name);
  await expect(page.getByRole('textbox', { name: 'Illness / symptoms' })).toHaveValue('');
});

test('someone who gives up is listed once, however often they start again', async ({ page, browser }) => {
  const mobile = newMobile();
  const name = uniqueName('Drop');
  await page.goto('/book-appointment');
  await fillPatientDetails(page, { name, mobile });
  await page.getByRole('combobox', { name: 'Service type' }).selectOption('lab_test');
  await expect
    .poll(async () => (await leadsOf(mobile))[0])
    .toMatchObject({
      step: 'service',
      serviceType: 'lab_test',
      attempts: 1,
    });
  // A reload loses nothing.
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Service type' })).toHaveValue('lab_test');

  // Later, on another device, the same number written another way.
  const other = await browser.newContext();
  const later = await other.newPage();
  await later.goto('/book-appointment');
  await fillPatientDetails(later, { name, mobile: `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}` });
  await expect.poll(async () => (await leadsOf(mobile))[0]?.attempts).toBe(2);
  expect(await leadsOf(mobile)).toHaveLength(1);
  await other.close();
});

test('a failed payment leaves the booking unpaid and lets the patient try again', async ({ page }) => {
  const { mobile } = await signUpPatient(page, 'Ravi Kumar');
  await page.goto(await doctorLink(2));
  await fillPatientDetails(page, { mobile });
  await nextStep(page);
  await pickFreeTime(page);
  await nextStep(page);
  await payWithoutMembership(page);
  await pay(page, '₹500');
  await page.getByRole('button', { name: 'Simulate a failed payment' }).click();
  await expect(page).toHaveURL(/\/pay\/result\//);
  await expect(page.getByText('Payment failed')).toBeVisible();
  expect((await leadsOf(mobile))[0]).toMatchObject({ status: 'payment_failed' });

  // "Try again" goes back to the bill, and this time it goes through.
  await page.getByRole('link', { name: 'Try again' }).click();
  await pay(page, '₹500');
  await page.getByRole('button', { name: /^Pay ₹\s?500$/ }).click();
  await expect(page.getByText('Payment successful')).toBeVisible();
  await expect.poll(async () => (await leadsOf(mobile))[0]?.status).toBe('converted');
});

test('a membership number is checked: another’s is refused, their own lowers the price', async ({ page }) => {
  const plans = await asAdmin<{ id: string; name: string }[]>('GET', '/memberships/plans');
  const join = async (token: string) => {
    const m = await asPatient(token, 'POST', '/memberships/purchase', { planId: plans[0]!.id });
    await payOnline(token, 'membership', m.id);
    const mine = await asPatient<{ memberNo: string }[]>(token, 'GET', '/memberships/mine');
    return mine[0]!.memberNo;
  };
  const me = await signUpPatient(page, 'Asha Rao');
  const myNumber = await join(await tokenOf(page));
  const otherNumber = await join((await patientToken()).token);

  await page.goto(await doctorLink(3));
  await fillPatientDetails(page, { mobile: me.mobile });
  await nextStep(page);
  await pickFreeTime(page);
  await nextStep(page);

  // Their own number is filled in and applied by itself.
  const number = page.getByRole('textbox', { name: 'Membership number' });
  await expect(number).toHaveValue(myNumber);
  await expect(page.getByText(/membership applied/)).toBeVisible();
  const price = page.getByRole('list', { name: 'Price' });
  await expect(price).not.toContainText(/Total to pay\s*₹500/);

  await number.fill(otherNumber);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
  await expect(price).toContainText(/Total to pay\s*₹500/);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText('Check the membership number, or continue without membership')).toBeVisible();

  await page.getByRole('button', { name: 'Continue without membership' }).click();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('button', { name: 'Pay ₹500 now' })).toBeVisible();
});

test('a hospital visit by speciality, for a relative who is added on the way', async ({ page }) => {
  const { mobile } = await signUpPatient(page, 'Sunil Jadhav');
  await page.goto('/book-appointment');
  await fillPatientDetails(page, { name: 'Kamal Jadhav', mobile });
  await page.getByRole('combobox', { name: 'Service type' }).selectOption('doctor');
  await page.getByRole('radio', { name: 'Any available doctor' }).check();
  await page.getByRole('combobox', { name: 'Speciality' }).selectOption({ index: 1 });
  await nextStep(page);
  await pickDay(page.getByRole('main'), hospitalDate(1));
  await pickFreeTime(page);
  await expect(page.getByText(/^You will see Dr\./)).toBeVisible();
  await nextStep(page);

  await page.getByRole('radio', { name: 'No', exact: true }).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText('Choose who this booking is for')).toBeVisible();
  await page.getByRole('combobox', { name: 'This booking is for' }).selectOption('parent');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/\/pay\/appointment\//);
  await page.goto('/my-family');
  await expect(page.getByRole('main')).toContainText('Kamal Jadhav');
});

test('lab tests, and a sample collected at home', async ({ page }) => {
  const { mobile } = await signUpPatient(page, 'Leela Menon');
  await page.goto('/book-appointment');
  await fillPatientDetails(page, { mobile, illness: 'Check-up' });
  const service = page.getByRole('combobox', { name: 'Service type' });
  await service.selectOption('lab_test');
  await nextStep(page);
  await expect(page.getByText('Choose at least one test')).toBeVisible();
  await page.getByRole('checkbox', { name: /^Complete Blood Count/ }).check();
  await nextStep(page);
  await pickDay(page.getByRole('main'), hospitalDate(1));
  await nextStep(page);
  await payWithoutMembership(page);
  await expect(page).toHaveURL(/\/pay\/lab_order\//);
  await expect(page.getByRole('button', { name: 'Pay ₹400 now' })).toBeVisible();

  await page.goto('/book-appointment');
  await fillPatientDetails(page, { mobile, illness: 'Check-up' });
  await service.selectOption('home_sample');
  const pin = page.getByRole('textbox', { name: 'PIN code' });
  await pin.fill('999999');
  await expect(page.getByText(/don't collect samples at 999999/)).toBeVisible();
  await nextStep(page);
  await expect(service).toBeVisible();
  await pin.fill('411001');
  await expect(page.getByText('We collect in Camp, Pune')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'City' })).toHaveValue('Pune');
  await page.getByRole('textbox', { name: 'House / flat no.' }).fill('Flat 4B');
  await page.getByRole('textbox', { name: 'Street' }).fill('MG Road');
  await page.getByRole('combobox', { name: "Patient's gender" }).selectOption('female');
  await page.getByRole('checkbox', { name: /^Complete Blood Count/ }).check();
  await nextStep(page);
  await pickDay(page.getByRole('main'), hospitalDate(2));
  await page.getByRole('radiogroup', { name: 'Collection time' }).locator('button:enabled').first().click();
  await nextStep(page);
  await page.getByRole('checkbox', { name: /I have read these instructions/ }).check();
  await payWithoutMembership(page);
  await expect(page).toHaveURL(/\/pay\/home_collection\//);
});
