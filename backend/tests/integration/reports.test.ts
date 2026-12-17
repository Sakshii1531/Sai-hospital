import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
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

async function tokenFor(role: 'admin' | 'patient', email: string, name = `${role} user`) {
  await UserModel.create({ name, email, role, passwordHash: await hashPassword('password123') });
  const res = await signIn(app, email);
  return { token: res.body.data.accessToken as string, id: res.body.data.user.id as string };
}

const today = hospitalToday();
const tomorrow = (() => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
})();

describe('admin reports', () => {
  it('summarises revenue, visits and lab orders, and exports them as CSV', async () => {
    const admin = (await tokenFor('admin', 'admin@example.com')).token;
    // A name that would run as a formula if a spreadsheet trusted it
    const patient = await tokenFor('patient', 'asha@example.com', '=HYPERLINK("http://evil")');

    const branchId = (
      await request(app)
        .post('/api/v1/branches')
        .set(as(admin))
        .send({ name: 'Main', code: 'MAIN', address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' })
    ).body.data.id;
    const departmentId = (
      await request(app).post('/api/v1/departments').set(as(admin)).send({ name: 'Cardiology' })
    ).body.data.id;
    const doctorId = (
      await request(app)
        .post('/api/v1/doctors')
        .set(as(admin))
        .send({
          name: 'Dr. Arjun Mehta',
          branchId,
          departmentId,
          qualification: 'MD',
          experienceYears: 10,
          consultationFee: 800,
          slotMinutes: 20,
          schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '12:00' })),
        })
    ).body.data.id;
    // Booked by the hospital for the patient (phone bookings), paid at the counter.
    const book = (time: string) =>
      request(app)
        .post('/api/v1/appointments')
        .set(as(admin))
        .send({ patientId: patient.id, doctorId, date: tomorrow, time })
        .expect(201)
        .then((r) => r.body.data.id as string);
    const paid = await book('09:00');
    await book('09:20');
    const cancelled = await book('09:40');
    await request(app).post(`/api/v1/appointments/${cancelled}/cancel`).set(as(patient.token)).expect(200);
    await request(app)
      .post('/api/v1/payments/counter')
      .set(as(admin))
      .send({ purpose: 'appointment', referenceId: paid, method: 'upi' })
      .expect(201);

    const testId = (
      await request(app)
        .post('/api/v1/diagnostics/tests')
        .set(as(admin))
        .send({
          name: 'Lipid profile',
          code: 'LIPID',
          price: 600,
          category: 'Pathology',
          turnaroundHours: 12,
          branchIds: [branchId],
        })
    ).body.data.id;
    await request(app)
      .post('/api/v1/diagnostics/orders')
      .set(as(admin))
      .send({ patientId: patient.id, branchId, date: tomorrow, testIds: [testId] })
      .expect(201);

    const summary = await request(app)
      .get('/api/v1/reports/summary')
      .query({ from: today, to: tomorrow })
      .set(as(admin))
      .expect(200);
    expect(summary.body.data).toMatchObject({
      from: today,
      to: tomorrow,
      revenue: {
        total: 800,
        count: 1,
        byPurpose: { appointment: 800, lab_order: 0 },
        byMethod: { upi: 800 },
      },
      visits: { total: 2, byStatus: { booked: 2, cancelled: 1 } },
      newPatients: 1,
      labOrders: { total: 1, billed: 600 },
      byDepartment: [{ name: 'Cardiology', visits: 2, completed: 0 }],
      topDoctors: [{ name: 'Dr. Arjun Mehta', department: 'Cardiology', visits: 2, feesCollected: 800 }],
      topTests: [{ name: 'Lipid profile', orders: 1, amount: 600 }],
    });
    expect(summary.body.data.daily).toEqual([
      { date: today, revenue: 800, visits: 0 },
      { date: tomorrow, revenue: 0, visits: 2 },
    ]);

    // Default range: the last 30 days up to today
    const defaults = await request(app).get('/api/v1/reports/summary').set(as(admin)).expect(200);
    expect(defaults.body.data.to).toBe(today);
    expect(defaults.body.data.daily).toHaveLength(30);

    const csv = await request(app)
      .get('/api/v1/reports/export/appointments.csv')
      .query({ from: today, to: tomorrow, branchId })
      .set(as(admin))
      .expect(200);
    expect(csv.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(csv.headers['content-disposition']).toBe(
      `attachment; filename="appointments_${today}_to_${tomorrow}.csv"`,
    );
    expect(csv.text.charCodeAt(0)).toBe(0xfeff); // BOM for Excel
    const lines = csv.text.slice(1).trim().split('\r\n');
    expect(lines[0]).toMatch(/^Date,Time,Token,Patient,/);
    expect(lines).toHaveLength(4); // header + 3 visits, cancelled included
    expect(lines[1]).toContain(`${tomorrow},09:00,1,"'=HYPERLINK(""http://evil"")",asha@example.com`);

    for (const dataset of ['payments', 'lab_orders', 'patients']) {
      const res = await request(app)
        .get(`/api/v1/reports/export/${dataset}.csv`)
        .query({ from: today, to: tomorrow })
        .set(as(admin))
        .expect(200);
      expect(res.text.trim().split('\r\n')).toHaveLength(2); // header + 1 row
    }

    // Validation and access
    await request(app)
      .get('/api/v1/reports/summary')
      .query({ from: tomorrow, to: today })
      .set(as(admin))
      .expect(422);
    await request(app)
      .get('/api/v1/reports/summary')
      .query({ from: '2025-01-01', to: '2026-12-31' })
      .set(as(admin))
      .expect(422);
    await request(app).get('/api/v1/reports/export/doctors.csv').set(as(admin)).expect(422);
    await request(app).get('/api/v1/reports/summary').set(as(patient.token)).expect(403);
  });

  it('exports membership sales: each plan sold in the range, online or at the counter', async () => {
    const admin = (await tokenFor('admin', 'admin@example.com')).token;
    const patient = await tokenFor('patient', 'ravi@example.com', 'Ravi Kumar');
    const planId = (
      await request(app)
        .post('/api/v1/memberships/plans')
        .set(as(admin))
        .send({
          name: 'Gold',
          price: 1999,
          validityDays: 365,
          benefits: [{ key: 'consultation_discount', type: 'percent', value: 20 }],
        })
        .expect(201)
    ).body.data.id;
    await request(app)
      .post('/api/v1/memberships')
      .set(as(admin))
      .send({ planId, patientId: patient.id, method: 'upi' })
      .expect(201);

    const csv = await request(app)
      .get('/api/v1/reports/export/memberships.csv')
      .query({ from: today, to: today })
      .set(as(admin))
      .expect(200);
    const lines = csv.text.slice(1).trim().split('\r\n');
    expect(lines[0]).toMatch(/^Sold on,Receipt no\.,Member ID,Patient,/);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('Ravi Kumar,ravi@example.com');
    expect(lines[1]).toMatch(/,Gold,no,1999,1999,upi,At counter,/);
    expect(lines[1]).toContain(`,${today},`);
    expect(lines[1]).toMatch(/,active,0$/);

    // Nothing was sold the day before
    const before = (() => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 1);
      return d.toISOString().slice(0, 10);
    })();
    const none = await request(app)
      .get('/api/v1/reports/export/memberships.csv')
      .query({ from: before, to: before })
      .set(as(admin))
      .expect(200);
    expect(none.text.trim().split('\r\n')).toHaveLength(1);
  });
});
