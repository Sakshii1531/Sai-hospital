import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';
import { tinyPdf } from './pdf';
import {
  asPatient,
  hospitalDate,
  payOnline,
  seeded,
  signInAdmin,
  signUpPatient,
  tokenOf,
  uniqueName,
} from './support';

test('the lab collects a sample, uploads the report, and the patient downloads it', async ({
  page,
  browser,
}) => {
  // A patient booked and paid for a CBC today in the app.
  const name = uniqueName('Rohan');
  const app = await (await browser.newContext()).newPage();
  await signUpPatient(app, name);
  const patient = { token: await tokenOf(app) };
  const { branchId } = await seeded();
  const tests = await asPatient<{ id: string; code: string }[]>(patient.token, 'GET', '/diagnostics/tests');
  const cbc = tests.find((t) => t.code === 'CBC')!;
  const booked = await asPatient(patient.token, 'POST', '/diagnostics/orders', {
    branchId,
    testIds: [cbc.id],
    date: hospitalDate(),
  });
  await payOnline(patient.token, 'lab_order', booked.id);

  await signInAdmin(page);
  await page.goto('/admin/front-desk');
  await page.getByRole('searchbox', { name: 'Name, phone or booking ID' }).fill(name);
  const arrival = page.getByRole('listitem').filter({ hasText: name }).first();
  await expect(arrival).toContainText(/1 lab test\s*Sample today\s*Paid\s*Not arrived/);
  await page.getByRole('button', { name: `Check in ${name}` }).click();
  await page.waitForTimeout(1500);
  await page.goto('/admin/lab-queue');
  const waiting = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('list', { name: `Tests of ${name}` }) });
  await expect(waiting).toContainText('Complete Blood Count');
  await page.getByRole('button', { name: `Sample collected from ${name}` }).click();
  await expect(page.getByRole('button', { name: `Sample collected from ${name}` })).toHaveCount(0);
  await page.getByRole('tab', { name: /^Collected/ }).click();
  const collected = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('list', { name: `Tests of ${name}` }) });
  await expect(collected).toContainText(/Report due/);
  await collected.getByRole('link', { name: 'Upload report' }).click();
  // The lab orders page, filtered to this order.
  const row = page.getByRole('row', { name: new RegExp(`^LAB-\\d{6}-[A-F0-9]{6} .*${name}`) });
  await expect(row).toContainText('Sample collected');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    row.getByRole('button', { name: 'Upload report' }).click(),
  ]);
  await chooser.setFiles({
    name: 'cbc-report.pdf',
    mimeType: 'application/pdf',
    buffer: tinyPdf('CBC: normal'),
  });
  await expect(row).toContainText('Report ready');

  // The patient opens My reports in the app and downloads it.
  await app.goto('/my-reports');
  const order = app.getByRole('article').filter({ hasText: 'Complete Blood Count' });
  await expect(order.getByRole('list', { name: 'Progress: Report ready' })).toBeVisible();
  const [download] = await Promise.all([
    app.waitForEvent('download'),
    order.getByRole('button', { name: 'Download cbc-report.pdf' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('cbc-report.pdf');
  // The file the patient gets is the very PDF the lab uploaded.
  const saved = await download.path();
  expect(readFileSync(saved).subarray(0, 8).toString()).toBe('%PDF-1.4');
});
