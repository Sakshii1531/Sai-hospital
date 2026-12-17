import { expect, test } from '@playwright/test';
import { DOCTOR, STAFF, newMobile, selectByText, signInAdmin, uniqueName } from './support';

// Staff use the admin panel; the receptionist and the doctor each see only their own screens.
test('the front desk checks in a walk-in and the doctor sees them waiting', async ({ browser }) => {
  const patient = uniqueName('Walkin');

  const desk = await browser.newPage();
  await signInAdmin(desk, STAFF.desk, STAFF.password);
  await desk.goto('/admin/front-desk');
  await expect(desk.getByRole('heading', { name: 'Front desk' })).toBeVisible();
  await desk.getByRole('button', { name: 'New walk-in' }).click();
  const form = desk.getByRole('dialog', { name: 'New walk-in' });
  await form.getByRole('textbox', { name: 'Mobile number' }).fill(newMobile());
  await expect(form.getByText(/^New patient\./)).toBeVisible();
  await form.getByRole('textbox', { name: 'Full name' }).fill(patient);
  await selectByText(form.getByRole('combobox', { name: 'Doctor' }), DOCTOR);
  await expect(form).toContainText('Consultation fee₹500');
  await form.getByRole('group', { name: 'Payment' }).getByText('Cash').click();
  await form.getByRole('button', { name: 'Book & check in' }).click();
  await expect(form).toBeHidden();

  await expect(desk.getByRole('status').filter({ hasText: patient })).toContainText(
    new RegExp(`is checked in\\. Token \\d+ in ${DOCTOR}'s queue\\. ₹500 received\\.`),
  );
  await desk.getByRole('tab', { name: /^Checked in/ }).click();
  await expect(desk.getByRole('listitem').filter({ hasText: patient }).first()).toBeVisible();

  // The doctor, signed in separately, has the walk-in in their queue.
  const doctor = await browser.newPage();
  await signInAdmin(doctor, STAFF.doctor, STAFF.password);
  await expect(doctor.getByRole('heading', { name: 'My patients' })).toBeVisible();
  await expect(doctor.getByRole('main')).toContainText(DOCTOR);
  await expect(doctor.getByRole('main')).toContainText(patient);
  // Earlier runs may have left walk-ins ahead of ours: see each one through until ours is called in.
  const withYou = doctor.getByRole('region', { name: 'With you now' });
  const next = doctor.getByRole('region', { name: 'Next patient' });
  for (let turn = 0; turn < 20 && !(await withYou.textContent())!.includes(patient); turn++) {
    const callIn = next.getByRole('button', { name: 'Call in' });
    const doneOnly = withYou.getByRole('button', { name: /^(Done only|Mark done)$/ });
    if (await callIn.isVisible()) await callIn.click();
    else await doneOnly.click();
    await expect(callIn.or(doneOnly).first()).toBeEnabled();
  }
  await expect(withYou).toContainText(patient);

  await withYou.getByRole('button', { name: 'Prescription & finish' }).click();
  const finish = doctor.getByRole('dialog', { name: new RegExp(`^Finish visit: #\\d+ ${patient}$`) });
  // A prescription is written by default, and needs a diagnosis.
  await expect(finish.getByRole('switch', { name: 'Write a prescription' })).toBeChecked();
  await finish.getByRole('button', { name: 'Finish visit' }).click();
  await expect(finish.getByText('Enter the diagnosis')).toBeVisible();
  await finish.getByRole('textbox', { name: 'Diagnosis' }).fill('Viral fever');
  await finish.getByRole('textbox', { name: 'Advice (optional)' }).fill('Rest and fluids');
  await finish.getByRole('button', { name: 'Finish visit' }).click();
  await expect(finish).toBeHidden();
  await expect(
    doctor.getByText(`${patient}'s visit is done, and the prescription is in their app.`),
  ).toBeVisible();
  await expect(withYou).not.toContainText(patient);

  // The front desk sees the visit as done, without reloading.
  await desk.getByRole('tab', { name: /^Done/ }).click();
  await expect(desk.getByRole('listitem').filter({ hasText: patient }).first()).toBeVisible();
});
