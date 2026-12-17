import { expect, test } from '@playwright/test';
import { tinyPdf } from './pdf';
import {
  asPatient,
  hospitalDate,
  payOnline,
  signInAdmin,
  signUpPatient,
  tokenOf,
  uniqueName,
} from './support';

const ADDRESS = {
  label: 'Home',
  houseNo: 'Flat 4B',
  street: 'MG Road',
  locality: 'Camp',
  city: 'Pune',
  pincode: '411001',
};

test('staff assign a technician to a home collection and see it through', async ({ page, browser }) => {
  test.slow(); // two people, many steps
  // A patient books a home collection in the app, to pay the technician in cash.
  const name = uniqueName('Pooja');
  const app = await (await browser.newContext()).newPage();
  await signUpPatient(app, name);
  const token = await tokenOf(app);
  const tests = await asPatient<{ id: string; code: string }[]>(token, 'GET', '/diagnostics/tests');
  // The first free collection window in the coming week (one technician serves every spec).
  let date = '';
  let slotStart = '';
  for (let days = 1; days <= 7 && !slotStart; days++) {
    date = hospitalDate(days);
    const day = await asPatient<{ slots: { start: string; bookable: boolean }[] }>(
      token,
      'GET',
      `/home-collection/slots?date=${date}&pincode=411001`,
    );
    slotStart = day.slots.find((s) => s.bookable)?.start ?? '';
  }
  const booking = await asPatient(token, 'POST', '/home-collection/bookings', {
    idempotencyKey: crypto.randomUUID(),
    testIds: [tests.find((t) => t.code === 'CBC')!.id],
    patientDetails: { name, phone: '9876543210', gender: 'female', dateOfBirth: '1990-05-05' },
    address: ADDRESS,
    date,
    slotStart,
    paymentMode: 'cash_on_collection',
    preparationAcknowledged: true,
  });

  await signInAdmin(page);
  await page.goto(`/admin/home-collections/${booking.id}`);
  await expect(page.getByText('Next step (1 of 4): Approve')).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Next step (2 of 4): Assign technician')).toBeVisible();
  await page.getByRole('button', { name: 'Assign technician' }).click();
  const assign = page.getByRole('dialog', { name: 'Assign technician' });
  await assign
    .getByRole('listitem')
    .filter({ hasText: 'Suresh Patil' })
    .getByRole('button', { name: 'Assign' })
    .click();
  await expect(assign).toBeHidden();
  await expect(page.getByText('Next step (3 of 4): Update visit')).toBeVisible();
  await page.getByRole('button', { name: 'On the way' }).click();
  await page.getByRole('button', { name: 'Reached' }).click();
  await page.getByRole('button', { name: 'Samples collected…' }).click();
  const record = page.getByRole('dialog', { name: 'Record sample collection' });
  await record
    .getByRole('checkbox', { name: "The technician checked the patient's name and age against an ID" })
    .check();
  await record.getByRole('combobox', { name: 'ID seen (optional)' }).selectOption({ label: 'Aadhaar' });
  await record.getByRole('radio', { name: 'Followed', exact: true }).check();
  await record.getByRole('checkbox', { name: /^Labelled with HS-/ }).check();
  await expect(record.getByRole('group', { name: '4. Payment taken: ₹500' })).toBeVisible();
  await record.getByRole('combobox', { name: 'Paid by' }).selectOption({ label: 'Cash' });
  await record.getByRole('button', { name: 'Save collection' }).click();
  await expect(record).toBeHidden();
  await expect(page.getByRole('main')).toContainText(/Sample collected\s*Paid/);
  await expect(page.getByRole('listitem').filter({ hasText: /^Paid/ })).toContainText('₹500');
  await page.getByRole('button', { name: 'Samples received at lab' }).click();
  await expect(page.getByText('Next step (4 of 4): Upload report')).toBeVisible();

  // The lab checks the sample in, then uploads the report.
  const sample = page.getByRole('listitem').filter({ hasText: /HS-[A-F0-9]{8}/ });
  await sample.getByRole('button', { name: 'Receive' }).click();
  await expect(sample.getByRole('button', { name: 'Receive' })).toHaveCount(0);
  await page
    .getByRole('group', { name: 'Upload a report for' })
    .getByRole('checkbox', { name: 'Complete Blood Count' })
    .check();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Report file' }).click(),
  ]);
  await chooser.setFiles({
    name: 'home-cbc.pdf',
    mimeType: 'application/pdf',
    buffer: tinyPdf('CBC: normal'),
  });
  await page.getByRole('button', { name: 'Upload report' }).click();
  await expect(page.getByRole('main')).toContainText(/Sample.*Report generated|Report generated/);

  // Released only after a check: until then the patient cannot see it.
  await expect(page.getByText('Next step (4 of 4): Release report')).toBeVisible();
  await page.getByRole('button', { name: 'Release to patient' }).click();
  await expect(page.getByRole('button', { name: 'Release to patient' })).toHaveCount(0);

  await app.goto(`/my-home-collections/${booking.id}`);
  // The patient follows it all in the app: technician, payment, and the released report.
  const mine = app.getByRole('main');
  await expect(app.getByRole('list', { name: 'Progress: Reports ready' })).toBeVisible();
  await expect(mine).toContainText(/Suresh Patil\s*Your technician · ID PHL-01/);
  await expect(app.getByRole('button', { name: 'home-cbc.pdf' })).toBeVisible();
  await expect(app.getByRole('listitem').filter({ hasText: /^Paid/ })).toContainText('₹500');
  await expect(mine).toContainText(/Payment received.*₹500 via cash/);
  // Staff stay anonymous to the patient, without a stray "· (admin)".
  await expect(mine).not.toContainText('(admin)');
  await expect(mine).not.toContainText('E2E Admin');
});

test("staff see a doctor's home visit through to the end", async ({ page, browser }) => {
  test.slow(); // two people, many steps
  // A patient books Dr. Ravi Shah to come home, and pays in the app.
  const name = uniqueName('Arjun');
  const app = await (await browser.newContext()).newPage();
  await signUpPatient(app, name);
  const token = await tokenOf(app);
  const doctors = await asPatient<{ id: string; name: string }[]>(token, 'GET', '/doctors');
  const doctorId = doctors.find((d) => d.name === 'Dr. Ravi Shah')!.id;
  // Staff mark a visit "on the way" only on its day: book today's first free time.
  const date = hospitalDate();
  const today = await asPatient<{ slots: { time: string; available: boolean }[] }>(
    token,
    'GET',
    `/home-visits/availability?doctorId=${doctorId}&date=${date}`,
  );
  const time = today.slots.find((s) => s.available)?.time;
  test.skip(!time, 'No home-visit time is left today');
  const visit = await asPatient(token, 'POST', '/home-visits', {
    doctorId,
    date,
    time: time!,
    address: ADDRESS,
    contactPhone: '9876543210',
    symptoms: 'High fever, cannot travel',
  });
  await payOnline(token, 'home_visit', visit.id);

  await signInAdmin(page);
  await page.goto(`/admin/home-visits/${visit.id}`);
  await page.getByRole('button', { name: 'Confirm route' }).click();
  await page.waitForTimeout(800);

  const confirm = page.getByRole('dialog', { name: /^Confirm HV-/ });
  await confirm
    .getByRole('textbox', { name: 'Route / note for the doctor (optional)' })
    .fill('Gate 2, lift to 4th floor');
  await confirm.getByRole('button', { name: 'Confirm visit' }).click();
  await expect(confirm).toBeHidden();
  await page.getByRole('button', { name: 'On the way' }).click();
  await page.getByRole('button', { name: 'Reached: enter code' }).click();
  const door = page.getByRole('dialog', { name: 'At the door' });
  const codeBox = door.getByRole('textbox', { name: "The patient's 4-digit visit code" });

  // The patient reads the code out from their app; a wrong one is refused.
  await app.goto(`/my-home-visits/${visit.id}`);
  const code = (await app.getByLabel(/^Code \d \d \d \d$/).getAttribute('aria-label'))!.replace(/\D/g, '');
  await codeBox.fill(code === '0000' ? '1111' : '0000');
  await door.getByRole('button', { name: 'Verify and start' }).click();
  await expect(door.getByRole('alert')).toBeVisible();
  await codeBox.fill(code);
  await door.getByRole('button', { name: 'Verify and start' }).click();
  await expect(door).toBeHidden();
  await expect(page.getByRole('main')).toContainText('Doctor reached; code checked');

  // The doctor has no sign-in here, so the hospital marks it done (a doctor would prescribe too).
  await page.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByRole('button', { name: 'Mark done' })).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('Done');

  // The patient's app shows it completed, and the code is no longer on show.
  await app.reload();
  await expect(app.getByRole('main')).toContainText('Completed');
  await expect(app.getByLabel(/^Code \d/)).toHaveCount(0);
  await expect(app.getByText('Paid ₹1,000')).toBeVisible();
});
