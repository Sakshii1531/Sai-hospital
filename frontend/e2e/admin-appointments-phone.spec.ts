import { expect, test } from '@playwright/test';

import { API, DOCTOR, hospitalDate, patientToken, seeded, signInAdmin } from './support';

/** Admin › Appointments on a phone: a short list; everything else is behind "View". */
test.describe('appointments on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('lists token, patient and doctor, and opens the details with the actions', async ({ page }) => {
    const { doctorId } = await seeded();
    const patient = await patientToken(undefined, 'Meera Joshi');
    const booked = await fetch(`${API}/appointments`, {
      method: 'POST',
      headers: { authorization: `Bearer ${patient.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ doctorId, date: hospitalDate(4), time: '09:00' }),
    });
    expect(booked.status).toBe(201);

    await signInAdmin(page);
    await page.goto('/admin/appointments');
    await expect(page.getByRole('columnheader')).toHaveText(['Token', 'Patient', 'Doctor', 'Details']);
    const row = page.getByRole('row', { name: /Meera Joshi/ }).first();
    await expect(row).toContainText(DOCTOR);
    await expect(row).not.toContainText('₹500');
    // Nothing to scroll sideways for.
    const overflow = await page.evaluate<number>(
      "(() => { const box = document.querySelector('table').parentElement; return box.scrollWidth - box.clientWidth; })()",
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await row.getByRole('button', { name: "View Meera Joshi's appointment" }).click();
    const details = page.getByRole('dialog', { name: 'Appointment details' });
    await expect(details).toContainText('9:00 AM');
    await expect(details).toContainText('₹500');
    await expect(details).toContainText('Awaiting payment');
  });
});
