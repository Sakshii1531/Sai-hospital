import { expect, test } from '@playwright/test';

import {
  ADMIN,
  API,
  DOCTOR,
  STAFF,
  hospitalDate,
  patientToken,
  seeded,
  signInAdmin,
  uniqueName,
} from './support';

test.describe('admin panel', () => {
  test('signs in, sees the overview, and finds a patient booking made in the app', async ({ page }) => {
    // A patient books a visit in the app (through the API), not yet paid.
    const { doctorId } = await seeded();
    const patient = await patientToken(undefined, 'Kiran Patil');
    const auth = { authorization: `Bearer ${patient.token}`, 'content-type': 'application/json' };
    const booked = await fetch(`${API}/appointments`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ doctorId, date: hospitalDate(3), time: '09:00' }),
    });
    expect(booked.status).toBe(201);

    await page.goto('/admin/login');
    await page.getByLabel('Email').fill(ADMIN.email);
    await page.getByLabel('Password', { exact: true }).fill(ADMIN.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin(\/|$)/);
    await expect(page.getByRole('heading', { name: 'Hospital overview' })).toBeVisible();

    await page.goto('/admin/appointments');
    await expect(page.getByRole('heading', { name: 'Appointments' })).toBeVisible();
    const row = page.getByRole('row', { name: /Kiran Patil/ });
    await expect(row).toContainText(DOCTOR);
    await expect(row).toContainText('9:00 AM');
    await expect(row).toContainText('₹500');
    // Held for the patient until the online payment comes in.
    await expect(row).toContainText('Awaiting payment');

    await page.goto('/admin/doctors');
    await expect(page.getByText(DOCTOR).filter({ visible: true }).first()).toBeVisible();
  });

  test('refuses a wrong password', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Email').fill(ADMIN.email);
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('refuses an account that does not exist', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Email').fill('nobody@e2e.test');
    await page.getByLabel('Password', { exact: true }).fill('whatever-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('adds a department, then takes it out of use', async ({ page }) => {
    const name = uniqueName('Cardiology');
    await signInAdmin(page);
    await page.goto('/admin/departments');
    await page.getByRole('button', { name: 'Add department' }).click();
    const form = page.getByRole('dialog', { name: 'Add department' });
    await form.getByRole('textbox', { name: 'Department name' }).fill(name);
    await form.getByRole('textbox', { name: 'Description (optional)' }).fill('Heart care');
    await form.getByRole('button', { name: 'Add department' }).click();
    await expect(form).toBeHidden();

    const row = page.getByRole('row', { name: new RegExp(`^${name} Heart care`) });
    const active = row.getByRole('switch', { name: `${name} active` });
    await expect(active).toBeChecked();
    await active.click();
    await expect(active).not.toBeChecked();
    await page.reload();
    await expect(page.getByRole('switch', { name: `${name} active` })).not.toBeChecked();
  });

  test('adds a lab test that patients can then find, and withdraws it', async ({ page }) => {
    const name = uniqueName('Lipid');
    const code = name.split(' ')[1]!.toUpperCase();
    await signInAdmin(page);
    await page.goto('/admin/diagnostics');
    await page.getByRole('button', { name: 'Add test' }).click();
    const form = page.getByRole('dialog', { name: 'Add test' });
    await form.getByRole('textbox', { name: 'Test name' }).fill(name);
    await form.getByRole('textbox', { name: 'Code' }).fill(code);
    await form.getByRole('combobox', { name: 'Category' }).fill('Pathology');
    await form.getByRole('textbox', { name: 'Sample type (optional)' }).fill('Serum');
    await form.getByRole('spinbutton', { name: 'Price (₹)' }).fill('750');
    await form.getByRole('spinbutton', { name: 'Fasting needed (hours)' }).fill('10');
    await form.getByRole('group', { name: 'Available at' }).getByText('Sai Hospital Main').click();
    await form.getByRole('button', { name: 'Add test' }).click();
    await expect(form).toBeHidden();
    const row = page.getByRole('row', { name: new RegExp(`^${name} ${code} · Serum Pathology`) });
    await expect(row).toContainText('₹750');

    // Patients see it in the public catalogue.
    const patient = await page.context().browser()!.newPage();
    await patient.goto('/tests');
    await patient.getByRole('searchbox', { name: 'Search tests' }).fill(name);
    await expect(patient.getByRole('heading', { name })).toBeVisible();
    await expect(patient.getByRole('article').filter({ hasText: name })).toContainText('₹750');

    // Withdrawn, it is gone from the catalogue.
    await row.getByRole('switch', { name: `${name} active` }).click();
    await expect(row.getByRole('switch', { name: `${name} active` })).not.toBeChecked();
    await patient.reload();
    await patient.getByRole('searchbox', { name: 'Search tests' }).fill(name);
    await expect(patient.getByRole('heading', { name })).toHaveCount(0);
    await patient.close();
  });

  test('a receptionist sees only the screens their role allows', async ({ page }) => {
    await signInAdmin(page, STAFF.desk, STAFF.password);
    const nav = page.getByRole('navigation', { name: 'Main' });
    // Front desk is a menu group with one screen per branch.
    await expect(nav.getByRole('button', { name: 'Front desk' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Departments' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Users' })).toHaveCount(0);
    // Typing the address of a screen the role cannot use lands on their own screen instead.
    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/admin\/front-desk(\/[a-f0-9]+)?$/);
    await expect(page.getByRole('heading', { name: 'Front desk' })).toBeVisible();
  });
});
