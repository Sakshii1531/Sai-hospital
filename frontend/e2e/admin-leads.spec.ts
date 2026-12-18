import { expect, test } from '@playwright/test';

import { API, newMobile, signInAdmin, uniqueName } from './support';

test('the hospital follows up on someone who left before paying', async ({ page }) => {
  const name = uniqueName('Lead');
  const mobile = newMobile();
  const res = await fetch(`${API}/leads/session`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionId: crypto.randomUUID(),
      step: 'service',
      name,
      phone: mobile,
      fatherName: 'Mohan Rao',
      age: 40,
      address: '12 MG Road, Pune',
      illness: 'Knee pain',
      serviceType: 'hospital',
    }),
  });
  expect(res.status).toBe(200);

  await signInAdmin(page);
  await page.goto('/admin/leads');
  await expect(page.getByRole('heading', { name: 'Leads / Incomplete bookings' })).toBeVisible();
  await page.getByPlaceholder('Search name or phone').fill(mobile);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Booking now');
  await expect(row).toContainText('Choosing a service');
  await expect(row).toContainText('Hospital Visit');

  await page.getByRole('button', { name: `Open ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Incomplete booking' });
  await expect(dialog).toContainText('Knee pain');
  await expect(dialog).toContainText('12 MG Road, Pune');
  await dialog.getByRole('textbox', { name: 'Note for the team' }).fill('Will come on Monday');
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await dialog.getByRole('button', { name: 'Mark contacted' }).click();
  await expect(dialog.getByRole('button', { name: 'Not contacted yet' })).toBeVisible();
  await page.screenshot({ path: 'test-results/admin-lead.png' });
  await dialog.getByRole('button', { name: 'Close: not booking' }).click();

  // Closed: out of the list of those to win back, still found under its status.
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Not booked yet' }).selectOption('closed');
  await expect(row).toContainText('Contacted');
});
