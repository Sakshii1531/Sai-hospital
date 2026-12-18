import { expect, test, type Page } from '@playwright/test';
import {
  STAFF,
  asAdmin,
  fillPatientDetails,
  hospitalTime,
  nextStep,
  payWithoutMembership,
  pickFreeTime,
  signInAdmin,
  seeded,
  signUpPatient,
  uniqueName,
  hospitalDate,
  pickDay,
} from './support';

// A fake camera and microphone, already allowed, for both sides of the call.
test.use({
  permissions: ['camera', 'microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
});

/**
 * A video doctor of this run, with a staff sign-in: their next slot is always free, so the call
 * opens within the hour (the e2e seed lets video calls be joined an hour ahead).
 */
async function newVideoDoctor() {
  const name = uniqueName('Dr. Video');
  const email = `${name.split(' ')[2]!.toLowerCase()}@e2e.test`;
  const { branchId, departmentId } = await seeded();
  const roles = await asAdmin<{ id: string; name: string }[]>('GET', '/roles');
  const user = await asAdmin('POST', '/staff', {
    name,
    email,
    password: STAFF.password,
    roleId: roles.find((r) => r.name === 'Doctor')!.id,
  });
  await asAdmin('POST', '/doctors', {
    name,
    branchId,
    departmentId,
    qualification: 'MBBS',
    experienceYears: 5,
    consultationFee: 500,
    slotMinutes: 20,
    schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
    offersVideo: true,
    userId: user.id,
  });
  return { name, email };
}

test('patient and doctor meet in the video room', async ({ page, browser }) => {
  const [hour, minute] = hospitalTime().split(':').map(Number);
  test.skip(hour! * 60 + minute! >= 23 * 60 + 20, 'No video slot is left today');
  const DOCTOR = await newVideoDoctor();

  const patient = uniqueName('Kavya');
  await signUpPatient(page, patient);
  await page.goto('/video-consult/book');
  await fillPatientDetails(page, { illness: 'Cough for a week' });
  await page.getByRole('button', { name: new RegExp(`^${DOCTOR.name}`) }).click();
  await nextStep(page);
  await pickDay(page.getByRole('main'), hospitalDate());
  await pickFreeTime(page);
  await nextStep(page);
  await payWithoutMembership(page);
  await page.getByRole('button', { name: 'Pay ₹500 now' }).click();
  await page.getByRole('button', { name: 'Pay ₹500', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
  await page.getByRole('link', { name: 'View video consultations' }).click();
  await page.getByRole('link').filter({ hasText: DOCTOR.name }).first().click();
  await page.getByRole('button', { name: 'Join video consultation' }).click();
  // The device check: camera and microphone both work.
  await expect(page).toHaveURL(/\/room$/);
  await page.getByRole('button', { name: 'Join video consultation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'You are in the waiting room.' })).toBeVisible();

  // The doctor sees the patient waiting and joins.
  const doctor = await browser.newPage();
  await signInAdmin(doctor, DOCTOR.email, STAFF.password);
  await doctor.goto('/admin/consultations');
  await doctor
    .getByRole('row', { name: new RegExp(patient) })
    .getByRole('link', { name: 'Open' })
    .click();
  await expect(
    doctor.getByRole('status').filter({ hasText: 'The patient is in the waiting room' }),
  ).toBeVisible();
  await doctor.getByRole('button', { name: 'Start consultation' }).click();
  // The doctor's own device check, then into the call.
  await expect(doctor.getByRole('listitem').filter({ hasText: /^Camera/ })).toContainText('Working');
  await doctor.getByRole('button', { name: 'Start consultation' }).click();

  // Connected: each side plays the other's camera (the fake device) as a live video.
  const remoteVideoPlays = (p: Page) =>
    expect
      .poll(
        () =>
          // The page's own <video> elements (not typed here: the e2e code has no DOM types).
          p.locator('video').evaluateAll(
            (all) =>
              (
                all as unknown as {
                  muted: boolean;
                  srcObject: unknown;
                  paused: boolean;
                  videoWidth: number;
                }[]
              ).filter((v) => !v.muted && v.srcObject && !v.paused && v.videoWidth > 0).length,
          ),
        { timeout: 20_000 },
      )
      .toBeGreaterThan(0);
  await remoteVideoPlays(doctor);
  await remoteVideoPlays(page);
  await expect(page.getByText('You are in the waiting room.')).toHaveCount(0);

  // The doctor's page follows at once: in progress, and the call can be completed.
  await expect(doctor.getByText('The patient is in the waiting room')).toHaveCount(0, { timeout: 5_000 });
  await expect(doctor.getByRole('main')).toContainText('In progress', { timeout: 5_000 });
  await doctor.getByRole('button', { name: 'Complete', exact: true }).click();
  const rx = doctor.getByRole('dialog', { name: 'Write the prescription' });
  await expect(rx.getByRole('textbox', { name: 'Complaints (optional)' })).toHaveValue('Cough for a week');
  await rx.getByRole('textbox', { name: 'Diagnosis' }).fill('Bronchitis');
  await rx.getByRole('textbox', { name: 'Advice (optional)' }).fill('Steam inhalation twice a day');
  await rx.getByRole('button', { name: 'Save prescription' }).click();
  // Saved: it shows on the page, then the call is completed.
  await expect(doctor.getByRole('main')).toContainText(/Diagnosis\s*Bronchitis/);
  const complete = doctor.getByRole('dialog', { name: 'Complete the consultation' });
  await complete
    .getByRole('textbox', { name: 'Private notes (not shown to the patient)' })
    .fill('Review if fever');
  await complete.getByRole('button', { name: 'Mark completed' }).click();
  await expect(complete).toBeHidden();
  await expect(doctor.getByRole('main')).toContainText('Completed');
  await expect(doctor.getByRole('button', { name: 'Leave' })).toHaveCount(0);

  // The patient's room ends by itself, and the prescription is waiting for them.
  await expect(page.getByRole('status').filter({ hasText: 'The consultation has ended.' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the consultation' }).click();
  const main = page.getByRole('main');
  await expect(page.getByText('The consultation is complete.')).toBeVisible();
  await expect(main).toContainText(/Diagnosis\s*Bronchitis/);
  await expect(main).toContainText(/Advice\s*Steam inhalation twice a day/);
  // The doctor's private notes stay private.
  await expect(main).not.toContainText('Review if fever');
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
  await doctor.close();
});
