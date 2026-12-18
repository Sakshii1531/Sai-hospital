import { expect, type Locator, type Page } from '@playwright/test';

/** The throwaway API started by playwright.config.ts (backend/scripts/e2e-server.ts). */
export const API = `http://127.0.0.1:${process.env.E2E_API_PORT ?? 5055}/api/v1`;
/** Every mobile signs in with this code on the e2e API. */
export const OTP = process.env.E2E_OTP_CODE ?? '123456';
export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@e2e.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-admin-password',
};
export const DOCTOR = 'Dr. Meera Iyer';
/** Seeded staff: they sign in to the admin panel, and their role decides what they see there. */
export const STAFF = {
  doctor: process.env.E2E_DOCTOR_EMAIL ?? 'meera@e2e.test',
  desk: process.env.E2E_DESK_EMAIL ?? 'desk@e2e.test',
  password: process.env.E2E_STAFF_PASSWORD ?? 'e2e-staff-password',
};

/** Chooses the option of a native <select> whose text contains `text` (labels can carry counts). */
export async function selectByText(select: Locator, text: string) {
  const option = select.locator('option', { hasText: text }).first();
  await expect(option).toBeAttached();
  await select.selectOption((await option.getAttribute('value'))!);
}

/** Signs in to the admin panel with an email and password (the admin, or a staff member). */
export async function signInAdmin(page: Page, email = ADMIN.email, password = ADMIN.password) {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin(?!\/login)(\/|$)/);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

let next = Date.now() % 1_000_000;
/** A fresh valid Indian mobile, so each test signs up a new patient. */
export const newMobile = () => `9${String(next++).padStart(9, '0')}`;

/** A name no other test uses, in letters only (names may not hold digits): "Walk Bcdfg". */
export function uniqueName(first: string) {
  let n = next++;
  let tag = '';
  for (let i = 0; i < 5; i++, n = Math.floor(n / 26)) tag += String.fromCharCode(97 + (n % 26));
  return `${first} ${tag[0]!.toUpperCase()}${tag.slice(1)}`;
}

/** "YYYY-MM-DD" in the hospital's time zone, `days` from today. */
export function hospitalDate(days = 0) {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

/** Picks a day in a calendar that is on the screen, going on to the next month when it has to. */
export async function pickDay(calendar: Locator, date: string) {
  const day = calendar.locator(`[data-date="${date}"]`);
  if ((await day.count()) === 0) await calendar.getByRole('button', { name: 'Next month' }).click();
  await day.click();
}

/** Opens a birth date field's calendar and picks the day by year and month. */
export async function pickBirthDate(scope: Page | Locator, date: string) {
  await scope.getByRole('button', { name: /^Date of birth/ }).click();
  const calendar = scope.getByRole('dialog', { name: /^Date of birth/ });
  await calendar.getByRole('combobox', { name: 'Year' }).selectOption(date.slice(0, 4));
  await calendar.getByRole('combobox', { name: 'Month' }).selectOption(date.slice(5, 7));
  await calendar.locator(`[data-date="${date}"]`).click();
}

/** "HH:MM" now, in the hospital's time zone. */
export function hospitalTime() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
}

export interface Seeded {
  branchId: string;
  departmentId: string;
  doctorId: string;
}

/** The seeded branch, department and doctor, read from the public API like the website does. */
export async function seeded(): Promise<Seeded> {
  const res = await fetch(`${API}/doctors`);
  const { data } = (await res.json()) as {
    data: { id: string; name: string; branch: { id: string }; department: { id: string } }[];
  };
  const doctor = data.find((d) => d.name === DOCTOR);
  if (!doctor) throw new Error(`${DOCTOR} is not seeded`);
  return { branchId: doctor.branch.id, departmentId: doctor.department.id, doctorId: doctor.id };
}

/**
 * Picks the first time still free on the booking page ("10:00 AM"). Specs share one database, so a
 * fixed time may already be someone else's: taken times are disabled.
 */
export async function pickFreeTime(page: Page) {
  const free = page
    .locator('button:enabled')
    .filter({ hasText: /^\d{1,2}:\d{2} [AP]M$/ })
    .first();
  await expect(free).toBeVisible();
  const time = (await free.textContent())!.trim();
  await free.click();
  await expect(free).toHaveAttribute('aria-pressed', 'true');
  return time;
}

/** A patient signs up through the sign-in page: mobile, texted code, then name and terms. */
export async function signUpPatient(page: Page, name = 'Asha Rao', mobile = newMobile()) {
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByRole('button', { name: 'Get code' }).click();
  // The code is checked as soon as the sixth digit is in, as when the phone fills it from the SMS.
  await page.getByLabel('6-digit code').fill(OTP);
  await page.getByLabel('Full name').fill(name);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return { name, mobile };
}

/** Calls the API as the seeded admin (to set up what a spec needs), returning `data`. */
export async function asAdmin<T = { id: string }>(method: string, path: string, body?: object): Promise<T> {
  const call = async (url: string, init: RequestInit) => {
    const res = await fetch(`${API}${url}`, init);
    const json = (await res.json()) as { data: unknown; error?: { message: string } };
    if (!res.ok) throw new Error(`${init.method} ${url} → ${res.status}: ${json.error?.message}`);
    return json.data;
  };
  const json = { 'content-type': 'application/json' };
  const login = (await call('/auth/admin/login', {
    method: 'POST',
    headers: json,
    body: JSON.stringify(ADMIN),
  })) as { accessToken: string };
  return (await call(path, {
    method,
    headers: { ...json, authorization: `Bearer ${login.accessToken}` },
    ...(body && { body: JSON.stringify(body) }),
  })) as T;
}

/** Calls the API with a patient's token, returning `data`. */
export async function asPatient<T = { id: string }>(
  token: string,
  method: string,
  path: string,
  body?: object,
) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body && { body: JSON.stringify(body) }),
  });
  const json = (await res.json()) as { data: T; error?: { message: string } };
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json.error)}`);
  return json.data;
}

/** Pays online through the e2e API's built-in test gateway, as the gateway page's "Pay" button does. */
export async function payOnline(token: string, purpose: string, referenceId: string) {
  const { paymentId } = await asPatient<{ paymentId: string }>(token, 'POST', '/payments/checkout', {
    purpose,
    referenceId,
  });
  await asPatient(token, 'POST', `/payments/mock/${paymentId}/complete`, { outcome: 'success' });
}

/**
 * The access token the signed-in page uses (it lives in memory only): read off the page's next API
 * call, so a spec can set data up through the API as that same person.
 */
export async function tokenOf(page: Page, path = '/my-account') {
  const [call] = await Promise.all([
    page.waitForRequest((r) => r.url().includes('/api/v1/') && !!r.headers()['authorization']),
    page.goto(path),
  ]);
  return call.headers()['authorization']!.replace(/^Bearer /, '');
}

/** An existing patient signs in on the sign-in page with their mobile and the texted code. */
export async function signInPatient(page: Page, mobile: string) {
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByRole('button', { name: 'Get code' }).click();
  await page.getByLabel('6-digit code').fill(OTP);
  await expect(page).not.toHaveURL(/\/login/);
}

/** Signs a patient in through the API (for tests about something else), returning their token. */
export async function patientToken(mobile = newMobile(), name = 'Ravi Kumar') {
  const post = async (path: string, body: object) => {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { data: Record<string, string> };
    if (!res.ok) throw new Error(`${path} → ${res.status}`);
    return json.data;
  };
  await post('/auth/otp/request', { mobile });
  const verified = await post('/auth/otp/verify', { mobile, code: OTP });
  const done = verified.signupToken
    ? await post('/auth/otp/complete-signup', { signupToken: verified.signupToken, name, acceptTerms: true })
    : verified;
  return { token: done.accessToken!, name, mobile };
}

/** The booking form's first step. A signed-in patient's name and number are filled in already. */
export async function fillPatientDetails(
  page: Page,
  { name, mobile, illness = 'Fever for 3 days' }: { name?: string; mobile?: string; illness?: string } = {},
) {
  if (name) await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  if (mobile) await page.getByRole('textbox', { name: 'Contact no.' }).fill(mobile);
  await page.getByRole('textbox', { name: "Father's name" }).fill('Mohan Rao');
  await page.getByRole('textbox', { name: 'Age' }).fill('34');
  await page.getByRole('textbox', { name: 'Address' }).fill('12 MG Road, Pune');
  await page.getByRole('textbox', { name: 'Illness / symptoms' }).fill(illness);
  await nextStep(page);
}

/** "Continue" in the booking form. */
export const nextStep = (page: Page) => page.getByRole('button', { name: 'Continue', exact: true }).click();

/** The booking form's last step for a patient without a membership. */
export async function payWithoutMembership(page: Page) {
  await page.getByRole('radio', { name: 'No', exact: true }).check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
}

export interface BookingLead {
  id: string;
  status: string;
  step: string;
  name: string;
  attempts: number;
  serviceType?: string;
}
/** What the hospital sees of a phone's unfinished (or finished) bookings. */
export const leadsOf = (mobile: string) => asAdmin<BookingLead[]>('GET', `/leads?search=${mobile}`);
