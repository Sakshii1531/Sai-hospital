import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const PIN = '411001';

async function account(role: 'admin' | 'patient', email: string) {
  await UserModel.create({ name: role, email, role, passwordHash: await hashPassword('password123') });
  return (await signIn(app, email)).body.data.accessToken as string;
}

/**
 * Packages (e.g. a full body check-up) are made of single tests and are booked like one test, at
 * the package price, through the same hospital lab and home collection checkouts; the order keeps
 * the package as one line with its tests, so the lab knows what to collect and run.
 */
describe('lab test packages', () => {
  let admin: string;
  let patient: string;
  let main: string;
  let east: string;
  let cbc: string;
  let lipid: string;
  let urine: string;
  let xray: string;

  const create = (body: Record<string, unknown>) =>
    request(app)
      .post('/api/v1/diagnostics/tests')
      .set(as(admin))
      .send({ category: 'Health packages', branchIds: [main], ...body });
  const makePackage = async (extra: Record<string, unknown> = {}) =>
    (
      await create({
        name: 'Full body check-up',
        code: 'FBC-PKG',
        price: 1200,
        isPackage: true,
        includedTestIds: [cbc, lipid, urine],
        homeCollection: true,
        preparation: 'Fast overnight.',
        ...extra,
      }).expect(201)
    ).body.data as { id: string; [k: string]: unknown };

  beforeEach(async () => {
    admin = await account('admin', 'admin@example.com');
    patient = await account('patient', 'patient@example.com');
    const branch = async (name: string, code: string) =>
      (
        await request(app)
          .post('/api/v1/branches')
          .set(as(admin))
          .send({ name, code, address: '1 Road', city: 'Pune', phone: '+91 20 1234 5678' })
      ).body.data.id as string;
    main = await branch('Main', 'MAIN');
    east = await branch('East', 'EAST');
    const test = async (body: Record<string, unknown>) =>
      (await create({ category: 'Pathology', turnaroundHours: 12, ...body }).expect(201)).body.data
        .id as string;
    cbc = await test({
      name: 'Complete blood count',
      code: 'CBC',
      price: 400,
      sampleType: 'Blood',
      homeCollection: true,
    });
    lipid = await test({
      name: 'Lipid profile',
      code: 'LIPID',
      price: 600,
      sampleType: 'Blood',
      fastingHours: 10,
      turnaroundHours: 24,
      homeCollection: true,
    });
    urine = await test({
      name: 'Urine routine',
      code: 'URINE',
      price: 200,
      sampleType: 'Urine',
      homeCollection: true,
    });
    xray = await test({
      name: 'Chest X-ray',
      code: 'XRAY',
      price: 500,
      category: 'Radiology',
      sampleType: 'Imaging',
    });
  });

  it('filters the catalogue by home collection and fasting, and sorts it', async () => {
    const codes = async (query: string) =>
      (
        await request(app).get(`/api/v1/diagnostics/tests?branchId=${main}&${query}`).expect(200)
      ).body.data.map((t: { code: string }) => t.code);
    expect(await codes('homeCollection=false')).toEqual(['XRAY']);
    expect(await codes('fasting=true')).toEqual(['LIPID']);
    expect(await codes('fasting=false&sort=price_asc')).toEqual(['URINE', 'CBC', 'XRAY']);
    expect(await codes('homeCollection=true&sort=price_desc')).toEqual(['LIPID', 'CBC', 'URINE']);
    // The same report time: by name.
    expect(await codes('sort=fastest')).toEqual(['XRAY', 'CBC', 'URINE', 'LIPID']);
    await request(app).get('/api/v1/diagnostics/tests?sort=best').expect(422);
  });

  it('takes its sample types, report time and fasting from its tests', async () => {
    const pkg = await makePackage();
    expect(pkg).toMatchObject({
      isPackage: true,
      price: 1200,
      sampleType: 'Blood, Urine',
      turnaroundHours: 24,
      fastingHours: 10,
      homeCollection: true,
    });
    expect((pkg.includes as { name: string }[]).map((i) => i.name)).toEqual([
      'Complete blood count',
      'Lipid profile',
      'Urine routine',
    ]);

    const list = async (kind: string) =>
      (
        (await request(app).get(`/api/v1/diagnostics/tests?kind=${kind}&limit=50`).expect(200)).body.data as {
          code: string;
        }[]
      ).map((t) => t.code);
    expect(await list('package')).toEqual(['FBC-PKG']);
    expect(await list('test')).not.toContain('FBC-PKG');

    // A renamed test shows its new name in the package.
    await request(app)
      .patch(`/api/v1/diagnostics/tests/${cbc}`)
      .set(as(admin))
      .send({ name: 'CBC with ESR' })
      .expect(200);
    const after = (await request(app).get(`/api/v1/diagnostics/tests/${pkg.id}`).expect(200)).body.data;
    expect(after.includes[0].name).toBe('CBC with ESR');
  });

  it('must fit together: real single tests, at its branches, collectable at home if offered so', async () => {
    const message = async (body: Record<string, unknown>) =>
      (
        await create({ name: 'Bad package', code: 'BAD-PKG', price: 900, isPackage: true, ...body }).expect(
          400,
        )
      ).body.error.message as string;

    expect(await message({ includedTestIds: [cbc, xray], homeCollection: true })).toMatch(/Chest X-ray/);
    expect(await message({ includedTestIds: [cbc, lipid], branchIds: [main, east] })).toMatch(
      /not offered at East/,
    );
    const pkg = await makePackage();
    expect(await message({ includedTestIds: [cbc, pkg.id] })).toMatch(/can't include another package/);
    await create({
      name: 'One test',
      code: 'ONE-PKG',
      price: 1,
      isPackage: true,
      includedTestIds: [cbc],
    }).expect(422);
    // A single test can't be given tests later.
    await request(app)
      .patch(`/api/v1/diagnostics/tests/${cbc}`)
      .set(as(admin))
      .send({ includedTestIds: [lipid, urine] })
      .expect(400);
  });

  it('is ordered at the hospital lab as one line that lists its tests', async () => {
    const pkg = await makePackage();
    const date = addHospitalDays(hospitalToday(), 1);
    const patientId = (await UserModel.findOne({ role: 'patient' }).lean())!._id.toString();
    const order = (testIds: string[]) =>
      request(app).post('/api/v1/diagnostics/orders').set(as(admin)).send({
        patientId,
        branchId: main,
        testIds,
        date,
      });

    const made = (await order([pkg.id, xray]).expect(201)).body.data;
    expect(made.subtotal).toBe(1700);
    expect(made.items).toHaveLength(2);
    expect(made.items[0]).toMatchObject({
      name: 'Full body check-up',
      price: 1200,
      sampleType: 'Blood, Urine',
    });
    expect(made.items[0].includes.map((i: { code: string }) => i.code)).toEqual(['CBC', 'LIPID', 'URINE']);
    // Fasting tests inside it: an early-morning visit.
    expect(made.collectionWindow).toBe('fasting_morning');

    // A test already in the package isn't charged twice.
    const twice = await order([pkg.id, cbc]).expect(400);
    expect(twice.body.error.message).toMatch(/already part of Full body check-up/);

    // Once a test in it is switched off, the package can't be ordered until the admin fixes it.
    await request(app)
      .patch(`/api/v1/diagnostics/tests/${urine}`)
      .set(as(admin))
      .send({ isActive: false })
      .expect(200);
    const broken = await order([pkg.id]).expect(400);
    expect(broken.body.error.message).toMatch(/Full body check-up is not available/);
  });

  it('is booked for home collection with one container per sample type of its tests', async () => {
    const pkg = await makePackage();
    await request(app)
      .patch('/api/v1/home-collection/settings')
      .set(as(admin))
      .send({
        areas: [{ pincode: PIN, area: 'Camp', city: 'Pune', branchId: main, extraCharge: 0, isActive: true }],
        collectionCharge: 0,
        freeCollectionAbove: 0,
        taxPercent: 0,
        slotCapacity: 2,
      })
      .expect(200);
    await request(app)
      .post('/api/v1/home-collection/technicians')
      .set(as(admin))
      .send({
        name: 'Suresh Patil',
        phone: '+91 90000 00001',
        employeeCode: 'PHL-01',
        branchId: main,
        schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '20:00' })),
      })
      .expect(201);

    const quote = await request(app)
      .post('/api/v1/home-collection/quote')
      .set(as(patient))
      .send({ testIds: [pkg.id], pincode: PIN })
      .expect(200);
    expect(quote.body.data.pricing.subtotal).toBe(1200);
    expect(quote.body.data.fastingHours).toBe(10);

    const booked = await request(app)
      .post('/api/v1/home-collection/bookings')
      .set(as(patient))
      .send({
        idempotencyKey: randomUUID(),
        testIds: [pkg.id],
        patientDetails: {
          name: 'Ravi Kumar',
          phone: '+91 98765 43210',
          gender: 'male',
          dateOfBirth: '1985-04-12',
        },
        address: {
          label: 'Home',
          houseNo: '4B',
          street: 'MG Road',
          locality: 'Camp',
          city: 'Pune',
          pincode: PIN,
        },
        date: addHospitalDays(hospitalToday(), 1),
        slotStart: '08:00',
        paymentMode: 'cash_on_collection',
        preparationAcknowledged: true,
      })
      .expect(201);
    const booking = booked.body.data;
    expect(booking.items).toHaveLength(1);
    expect(booking.items[0].includes).toHaveLength(3);
    const samples = booking.samples as { sampleType: string; testIds: string[]; tests: string[] }[];
    expect(samples.map((s) => s.sampleType).sort()).toEqual(['Blood', 'Urine']);
    // Both containers report under the package, and say which of its tests they are for.
    for (const s of samples) expect(s.testIds).toEqual([pkg.id]);
    expect(samples.find((s) => s.sampleType === 'Blood')!.tests[0]).toBe(
      'Full body check-up (Complete blood count, Lipid profile)',
    );
  });

  it('lists the tests and packages picked for the home page', async () => {
    const pkg = await makePackage({ featured: true });
    expect(pkg.featured).toBe(true);
    await request(app)
      .patch(`/api/v1/diagnostics/tests/${cbc}`)
      .set(as(admin))
      .send({ featured: true })
      .expect(200);
    const featured = await request(app).get('/api/v1/diagnostics/tests?featured=true').expect(200);
    expect(featured.body.data.map((t: { id: string }) => t.id).sort()).toEqual([cbc, pkg.id].sort());
    const others = await request(app).get('/api/v1/diagnostics/tests?featured=false').expect(200);
    expect(others.body.data.map((t: { id: string }) => t.id)).not.toContain(cbc);
  });
});
