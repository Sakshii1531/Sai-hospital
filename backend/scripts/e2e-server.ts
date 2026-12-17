/**
 * The API for the browser end-to-end tests (frontend/e2e): the real server on a throwaway
 * in-memory MongoDB, seeded with what the tests need, and nothing outside this machine.
 *
 *   npm run e2e:server            (Playwright starts it by itself)
 *
 * - backend/.env is never read (NODE_ENV=test), and every outside service is switched off:
 *   no Redis, no mail, no Cloudinary, no Razorpay (the built-in test gateway takes payments),
 *   no push. Patients sign in with any mobile and the code E2E_OTP_CODE.
 * - Seeded through the API itself: a Super Admin (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD), one
 *   branch and department; Dr. Meera Iyer (hospital and video, all day; signs in as
 *   meera@e2e.test), Dr. Ravi Shah (house calls at PIN 411001); a receptionist (desk@e2e.test);
 *   lab tests with home collection at 411001 and a technician; a membership plan.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { MongoMemoryServer } from 'mongodb-memory-server';

const PORT = process.env.E2E_API_PORT ?? '5055';
const OTP = process.env.E2E_OTP_CODE ?? '123456';
const PINCODE = '411001';
const STAFF = { doctor: 'meera@e2e.test', desk: 'desk@e2e.test', password: 'e2e-staff-password' };
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@e2e.test',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-admin-password',
};

for (const key of [
  'REDIS_URL',
  'SMTP_HOST',
  'SMTP_USER',
  'SMTP_PASS',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'OTP_TEST_NUMBERS',
]) {
  delete process.env[key];
}

const mongo = await MongoMemoryServer.create();
const uploads = mkdtempSync(path.join(tmpdir(), 'sai-e2e-uploads-'));
Object.assign(process.env, {
  NODE_ENV: 'test',
  APP_ENV: 'test',
  PORT,
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  MONGODB_URI: mongo.getUri('sai-e2e'),
  JWT_ACCESS_SECRET: 'e2e-access-secret-that-is-at-least-32-chars',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-that-is-at-least-32-chars',
  BCRYPT_ROUNDS: '4',
  MOCK_OTP: 'true',
  MOCK_OTP_CODE: OTP,
  UPLOAD_DIR: uploads,
  // Playwright drives a handful of tabs from one address.
  RATE_LIMIT_MAX: '100000',
  RATE_LIMIT_USER_MAX: '100000',
});

const stop = async () => {
  await mongo.stop().catch(() => undefined);
  rmSync(uploads, { recursive: true, force: true });
};
process.once('exit', () => rmSync(uploads, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop());

// Starts listening (and connects to the database) on import.
await import('../src/server.js');

const { hashPassword } = await import('../src/modules/auth/password.js');
const { UserModel } = await import('../src/modules/users/user.model.js');
await UserModel.create({
  name: 'E2E Admin',
  email: ADMIN.email,
  role: 'admin',
  passwordHash: await hashPassword(ADMIN.password),
});

const base = `http://127.0.0.1:${PORT}/api/v1`;
async function api<T>(method: string, url: string, body?: unknown, token?: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(base + url, {
        method,
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      const json = (await res.json()) as { data: T; error?: { message: string } };
      if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${json.error?.message}`);
      return json.data;
    } catch (err) {
      // The server may still be opening its port.
      if (attempt < 50 && err instanceof TypeError) await new Promise((r) => setTimeout(r, 100));
      else throw err;
    }
  }
}

const { accessToken } = await api<{ accessToken: string }>('POST', '/auth/admin/login', ADMIN);
const make = (url: string, body: unknown) => api<{ id: string }>('POST', url, body, accessToken);
const branch = await make('/branches', {
  name: 'Sai Hospital Main',
  code: 'MAIN',
  address: '12 MG Road',
  city: 'Pune',
  phone: '+91 20 1234 5678',
  latitude: 18.52,
  longitude: 73.85,
  isPrimary: true,
});
const department = await make('/departments', { name: 'General Medicine' });
const everyDay = (start: string, end: string) => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start, end }));

// Staff: a doctor who signs in (OPD, video calls) and a receptionist at the branch.
const doctorRole = await make('/roles', { name: 'Doctor', permissions: ['teleconsult.conduct'] });
const deskRole = await make('/roles', { name: 'Receptionist', permissions: ['front_desk.use'] });
const doctorUser = await make('/staff', {
  name: 'Dr. Meera Iyer',
  email: STAFF.doctor,
  password: STAFF.password,
  roleId: doctorRole.id,
});
await make('/staff', {
  name: 'Riya Desk',
  email: STAFF.desk,
  password: STAFF.password,
  roleId: deskRole.id,
  branchId: branch.id,
});

// Sees patients at the hospital and on video, all day, every day.
await make('/doctors', {
  name: 'Dr. Meera Iyer',
  branchId: branch.id,
  departmentId: department.id,
  qualification: 'MBBS, MD',
  experienceYears: 12,
  consultationFee: 500,
  slotMinutes: 20,
  schedule: everyDay('00:00', '23:40'),
  offersVideo: true,
  userId: doctorUser.id,
});
// Mornings at the hospital, house calls in the afternoon and evening.
await make('/doctors', {
  name: 'Dr. Ravi Shah',
  branchId: branch.id,
  departmentId: department.id,
  qualification: 'MBBS',
  experienceYears: 8,
  consultationFee: 600,
  slotMinutes: 20,
  schedule: everyDay('07:00', '10:00'),
  offersHomeVisit: true,
  homeVisitSchedule: everyDay('12:00', '22:00'),
});
await api(
  'PATCH',
  '/home-visits/settings',
  {
    defaultFee: 400,
    areas: [{ pincode: PINCODE, area: 'Camp', branchId: branch.id }],
    minNoticeHours: 1,
  },
  accessToken,
);

// Video calls bookable right up to their start and joinable an hour ahead, so a spec can book the
// next free slot and walk into the room at once (the defaults: 30 min notice, open 10 min before).
await api('PATCH', '/teleconsult/settings', { minNoticeMinutes: 0, joinOpensMinutesBefore: 60 }, accessToken);

// Lab tests, at the hospital and at home.
for (const test of [
  { name: 'Complete Blood Count', code: 'CBC', price: 400, sampleType: 'Blood (EDTA)' },
  { name: 'Thyroid Profile', code: 'TSH', price: 600, sampleType: 'Serum' },
]) {
  await make('/diagnostics/tests', {
    ...test,
    category: 'Pathology',
    turnaroundHours: 12,
    branchIds: [branch.id],
    homeCollection: true,
  });
}
await api(
  'PATCH',
  '/home-collection/settings',
  {
    areas: [
      { pincode: PINCODE, area: 'Camp', city: 'Pune', branchId: branch.id, extraCharge: 0, isActive: true },
    ],
    collectionCharge: 100,
    // Room for every spec's bookings, in every window.
    slotCapacity: 20,
  },
  accessToken,
);
await make('/home-collection/technicians', {
  name: 'Suresh Patil',
  phone: '+91 90000 00001',
  employeeCode: 'PHL-01',
  branchId: branch.id,
  schedule: everyDay('06:00', '22:00'),
});

await make('/memberships/plans', {
  name: 'Gold Care',
  price: 1999,
  validityDays: 365,
  benefits: [{ key: 'consultation_discount', type: 'percent', value: 20 }],
});

process.stdout.write(`E2E API ready on ${base}\n`);
