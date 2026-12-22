import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOpenApiDocument } from '../../src/api/openapi.js';
import { createApp } from '../../src/app.js';
import { addHospitalDays, hospitalToday } from '../../src/core/time/hospital-time.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, requestCode, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

const today = hospitalToday();
const prescription = {
  diagnosis: 'Viral fever',
  medicines: [{ name: 'Paracetamol 650', dosage: '1 tablet', frequency: 'Twice a day', duration: '3 days' }],
};

describe('front desk and doctor OPD', () => {
  let admin: Who;
  let patient: Who;
  let desk: Who;
  let doctor: Who;
  let otherDoctor: Who;
  let branchId: string;
  let otherBranchId: string;
  let doctorId: string;
  let otherDoctorId: string;
  let deskRoleId: string;
  let patientMobile: string;

  const call = (who: Who, method: Method, path: string, body?: object) => {
    const agent = request(app);
    const req = agent[method](`/api/v1${path}`).set({ Authorization: `Bearer ${who.token}` });
    return body ? req.send(body) : req;
  };
  const login = async (email: string): Promise<Who> => {
    const res = await signIn(app, email);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const make = async (path: string, body: object) =>
    (await call(admin, 'post', path, body).expect(201)).body.data.id as string;
  /** The day as the desk sees it; every booking in these tests is a doctor visit on its own. */
  const deskToday = async (search?: string) => {
    const { data } = (
      await call(
        desk,
        'get',
        `/front-desk/today${search ? `?search=${encodeURIComponent(search)}` : ''}`,
      ).expect(200)
    ).body;
    return { ...data, visits: data.arrivals.map((a: { visit: object }) => a.visit) };
  };
  const myDay = async (who: Who) =>
    (await call(who, 'get', '/appointments/my-day').expect(200)).body.data.board;

  /**
   * A booking of the patient's made by the hospital (on the phone, or in the admin panel): confirmed,
   * paid at the counter. Moved to `minutes` from now today (or another day).
   */
  const booking = async (withDoctor: string, minutes: number, date = today, body: object = {}) => {
    const bookedFor = addHospitalDays(today, 1);
    const slots = (
      await call(
        patient,
        'get',
        `/appointments/availability?doctorId=${withDoctor}&date=${bookedFor}`,
      ).expect(200)
    ).body.data.slots as { time: string; available: boolean }[];
    const { id } = (
      await call(admin, 'post', '/appointments', {
        doctorId: withDoctor,
        date: bookedFor,
        time: slots.find((s) => s.available)!.time,
        patientId: patient.id,
        ...body,
      }).expect(201)
    ).body.data;
    const startsAt = new Date(Date.now() + minutes * 60_000);
    await AppointmentModel.updateOne(
      { _id: id },
      { date, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    );
    return id as string;
  };

  beforeEach(async () => {
    const passwordHash = await hashPassword('password123');
    await UserModel.create({ name: 'Root Admin', email: 'root@example.com', role: 'admin', passwordHash });
    admin = await login('root@example.com');
    patientMobile = newMobile();
    await UserModel.create({
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: 'patient',
      mobile: patientMobile,
      phone: patientMobile,
      bloodGroup: 'B+',
      dateOfBirth: '1990-01-01',
    });
    patient = await login('asha@example.com');

    const branch = (name: string, code: string) =>
      make('/branches', { name, code, address: '12 MG Road', city: 'Pune', phone: '+91 20 1234 5678' });
    branchId = await branch('Main', 'MAIN');
    otherBranchId = await branch('City', 'CITY');
    const departmentId = await make('/departments', { name: 'General Medicine' });
    const roleId = await make('/roles', { name: 'Doctor', permissions: ['teleconsult.conduct'] });
    deskRoleId = await make('/roles', { name: 'Receptionist', permissions: ['front_desk.use'] });

    const makeDoctor = async (name: string, email: string, at: string) => {
      const userId = await make('/staff', { name, email, password: 'password123', roleId });
      const id = await make('/doctors', {
        name,
        branchId: at,
        departmentId,
        qualification: 'MBBS',
        experienceYears: 5,
        consultationFee: 500,
        slotMinutes: 20,
        schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
        userId,
      });
      return { id, who: await login(email) };
    };
    ({ id: doctorId, who: doctor } = await makeDoctor('Dr. Meera Iyer', 'meera@example.com', branchId));
    ({ id: otherDoctorId, who: otherDoctor } = await makeDoctor(
      'Dr. Ravi Shah',
      'ravi@example.com',
      otherBranchId,
    ));

    await make('/staff', {
      name: 'Riya Desk',
      email: 'desk@example.com',
      password: 'password123',
      roleId: deskRoleId,
      branchId,
    });
    desk = await login('desk@example.com');
  });

  it('needs a branch on the account, and never mixes with other permissions', async () => {
    const account = {
      name: 'No Branch',
      email: 'nb@example.com',
      password: 'password123',
      roleId: deskRoleId,
    };
    const res = await call(admin, 'post', '/staff', account).expect(400);
    expect(res.body.error.details[0].path).toBe('branchId');
    await call(admin, 'post', '/roles', {
      name: 'Mixed',
      permissions: ['front_desk.use', 'payments.view'],
    }).expect(400);
    await call(admin, 'patch', `/roles/${deskRoleId}`, {
      permissions: ['front_desk.use', 'appointments.view'],
    }).expect(400);

    // Another role: the branch is no longer kept. Back at the desk: it must be chosen again.
    const accountant = await make('/roles', { name: 'Accountant', permissions: ['payments.view'] });
    const moved = await call(admin, 'patch', `/staff/${desk.id}`, { roleId: accountant }).expect(200);
    expect(moved.body.data.branchId).toBeUndefined();
    await call(admin, 'patch', `/staff/${desk.id}`, { roleId: deskRoleId }).expect(400);
  });

  it('reaches nothing but the front desk', async () => {
    // Every documented route, with a real visit where an id is needed.
    const visitId = await booking(doctorId, 60);
    const open: string[] = [];
    const paths = getOpenApiDocument().paths ?? {};
    for (const [path, item] of Object.entries(paths)) {
      if (path.startsWith('/auth') || path.startsWith('/front-desk')) continue;
      // An endless event stream for any signed-in user, carrying only "refetch this" for their own
      // data (tested in home-visits.test.ts): it would hold this loop open.
      if (path === '/live') continue;
      for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) {
        if (!(item as Record<string, unknown>)[method]) continue;
        const res = await call(
          desk,
          method,
          path.replace(/\{\w+\}/g, visitId),
          method === 'get' ? undefined : {},
        );
        if (res.status !== 403 && res.status !== 404) open.push(`${method} ${path}`);
      }
    }
    // An exact list, so a new route that forgets to check a permission fails here.
    expect(open.sort()).toEqual(
      [
        // Their own account and messages.
        'get /users/me',
        'patch /users/me',
        'put /users/me/photo',
        'delete /users/me/photo',
        'get /inbox',
        'get /inbox/unread-count',
        'post /inbox/read-all',
        'get /inbox/push',
        'post /inbox/push/subscribe',
        'post /inbox/push/unsubscribe',
        // What any visitor of the website can see or send.
        'get /branches',
        'get /departments',
        'get /doctors',
        'get /appointments/availability',
        'get /diagnostics/tests',
        'get /diagnostics/tests/categories',
        'get /memberships/plans',
        'get /memberships/verify/{memberNo}',
        'get /teleconsult/settings',
        'get /home-collection/config',
        'get /home-collection/serviceability',
        'get /home-collection/slots',
        'put /leads/session',
        'get /home-visits/config',
        'get /home-visits/serviceability',
        'get /payments/config',
        'post /payments/webhook',
        'get /settings',
        'get /about',
        'get /faqs',
        'get /announcements',
        'get /banners',
        'get /blogs',
        'get /blogs/categories',
        'get /reviews',
        'get /seo/sitemap.xml',
        'post /newsletter/subscribers',
        'post /support/conversations',
        'post /support/conversations/{id}/messages',
        // Refused for its empty body here; with a valid one it is a 404 (below).
        'patch /visits/{id}',
      ].sort(),
    );

    await call(desk, 'patch', `/visits/${visitId}`, { notes: 'x' }).expect(404);

    await call(desk, 'get', `/appointments/${visitId}`).expect(403);
    await call(desk, 'get', `/visits/${visitId}`).expect(404);
    await call(desk, 'get', `/visits/${visitId}/history`).expect(404);
    await call(desk, 'get', '/users?role=patient').expect(403);
  }, 60_000);

  it("quotes a doctor's fee at the desk, for someone new or a known patient", async () => {
    const quote = (query: string) => call(desk, 'get', `/front-desk/quote?${query}`);

    const stranger = await quote(`doctorId=${doctorId}`).expect(200);
    expect(stranger.body).toEqual({ success: true, data: { baseFee: 500, fee: 500 } });

    const known = await quote(`doctorId=${doctorId}&patientId=${patient.id}`).expect(200);
    expect(known.body.data).toEqual({ baseFee: 500, fee: expect.any(Number) });
    expect(known.body.data.fee).toBeLessThanOrEqual(500);

    // Only this branch's doctors, a real id, and desk staff only.
    await quote(`doctorId=${otherDoctorId}`).expect(404);
    await quote('doctorId=nope').expect(422);
    await quote('').expect(422);
    await call(patient, 'get', `/front-desk/quote?doctorId=${doctorId}`).expect(403);
    await request(app).get(`/api/v1/front-desk/quote?doctorId=${doctorId}`).expect(401);
  });

  it('only knows its own branch', async () => {
    const mine = await booking(doctorId, 60);
    const theirs = await booking(otherDoctorId, 60);
    const day = await deskToday();
    expect(day.branch).toEqual({ id: branchId, name: 'Main' });
    expect(day.visits.map((v: { id: string }) => v.id)).toEqual([mine]);
    expect((await deskToday('Asha')).visits).toHaveLength(1);

    // Asking for another branch changes nothing; its visits don't exist here.
    const asked = await call(desk, 'get', `/front-desk/today?branchId=${otherBranchId}`).expect(200);
    expect(asked.body.data.branch.id).toBe(branchId);
    await call(desk, 'post', `/front-desk/arrivals/${theirs}/check-in`).expect(404);
    await call(desk, 'post', `/front-desk/arrivals/${theirs}/payment`, { method: 'cash' }).expect(404);
    await call(desk, 'get', `/front-desk/arrivals/${theirs}/invoice.pdf`).expect(404);
    await call(desk, 'post', '/front-desk/walk-ins', {
      mobile: newMobile(),
      name: 'New Person',
      doctorId: otherDoctorId,
    }).expect(404);

    // Moving the account takes effect at once, without signing in again.
    await call(admin, 'patch', `/staff/${desk.id}`, { branchId: otherBranchId }).expect(200);
    expect((await deskToday()).visits.map((v: { id: string }) => v.id)).toEqual([theirs]);
    await call(admin, 'patch', `/staff/${desk.id}`, { isActive: false }).expect(200);
    await call(desk, 'get', '/front-desk/today').expect(403);

    // A Super Admin may stand in at any branch, but has to say which.
    await call(admin, 'get', '/front-desk/today').expect(403);
    await call(admin, 'get', `/front-desk/today?branchId=${branchId}`).expect(200);
    await call(doctor, 'get', '/front-desk/today').expect(403);
    await call(patient, 'get', '/front-desk/today').expect(403);
  });

  it("lists the branches an account may work the desk of, with today's bookings at each", async () => {
    await booking(doctorId, 60);
    await booking(otherDoctorId, 60);
    await booking(otherDoctorId, 120);
    const branches = async (who: Who) =>
      (await call(who, 'get', '/front-desk/branches').expect(200)).body.data;

    // The reception sees only its own branch.
    expect(await branches(desk)).toEqual([{ id: branchId, name: 'Main', today: 1 }]);
    // A Super Admin sees every active branch.
    expect(await branches(admin)).toEqual(
      expect.arrayContaining([
        { id: branchId, name: 'Main', today: 1 },
        { id: otherBranchId, name: 'City', today: 2 },
      ]),
    );
    await call(admin, 'patch', `/branches/${otherBranchId}`, { isActive: false }).expect(200);
    expect((await branches(admin)).map((b: { id: string }) => b.id)).toEqual([branchId]);
    await call(doctor, 'get', '/front-desk/branches').expect(403);
  });

  it('finds a booking by name, phone or booking ID, without anything clinical', async () => {
    const id = await booking(doctorId, 60, today, { notes: 'Chest pain since Monday' });
    const { visits, summary } = await deskToday();
    expect(summary).toEqual({
      total: 1,
      expected: 1,
      waiting: 0,
      atLab: 0,
      withDoctor: 0,
      done: 0,
      unpaid: 1,
    });
    expect(JSON.stringify(visits)).not.toContain('Chest pain');
    expect(visits[0].bookingNo).toBe(`APT-${id.slice(-8).toUpperCase()}`);

    const ofPatient = (await call(patient, 'get', `/appointments/${id}`).expect(200)).body.data;
    for (const search of [
      'asha',
      patientMobile,
      `+91 ${patientMobile.slice(0, 5)} ${patientMobile.slice(5)}`,
      patientMobile.slice(-4),
      ofPatient.bookingNo,
      ofPatient.bookingNo.toLowerCase(),
      ofPatient.bookingNo.slice(4),
    ])
      expect((await deskToday(search)).visits, search).toHaveLength(1);
    expect((await deskToday('Nobody')).visits).toHaveLength(0);
  });

  it('shows one visit in full: patient, booking and payment, nothing clinical', async () => {
    const id = await booking(doctorId, 60, today, { notes: 'Chest pain since Monday' });
    const details = async (who: Who, status = 200) =>
      (await call(who, 'get', `/front-desk/arrivals/${id}`).expect(status)).body.data;
    expect(await details(desk)).toMatchObject({
      id,
      email: 'asha@example.com',
      dateOfBirth: '1990-01-01',
      kind: 'visit',
      branch: { id: branchId },
      visitDetails: { baseFee: 500, discount: 0, bookedBy: 'admin' },
      visit: { payment: 'unpaid' },
      due: 500,
    });
    await call(desk, 'post', `/front-desk/arrivals/${id}/payment`, { method: 'cash' }).expect(200);
    await call(desk, 'post', `/front-desk/arrivals/${id}/check-in`).expect(200);
    await call(doctor, 'post', `/appointments/${id}/call`).expect(200);
    await call(doctor, 'post', `/visits/${id}/finish`, { prescription }).expect(200);
    const after = await details(desk);
    expect(after).toMatchObject({
      state: 'done',
      due: 0,
      visitDetails: {
        completedAt: expect.any(String),
        paid: { method: 'cash', takenBy: 'Riya Desk', together: false, invoiceNo: expect.any(String) },
      },
    });
    expect(JSON.stringify(after)).not.toMatch(/Chest pain|B\+|rescription|Viral|Paracetamol/);

    await details(doctor, 403);
    await call(admin, 'patch', `/staff/${desk.id}`, { branchId: otherBranchId }).expect(200);
    await details(desk, 404);
  });

  it('a missed booking that is still valid is found by searching, and can be checked in', async () => {
    await call(admin, 'patch', '/settings', { appointmentValidityDays: 2 }).expect(200);
    const id = await booking(doctorId, -24 * 60, addHospitalDays(today, -1));
    expect((await deskToday()).visits).toHaveLength(0);
    const [found] = (await deskToday('Asha')).visits;
    expect(found).toMatchObject({ id, canCheckIn: true, validUntil: expect.any(String) });
    const checkedIn = await call(desk, 'post', `/front-desk/arrivals/${id}/check-in`).expect(200);
    expect(checkedIn.body.data.visit).toMatchObject({ state: 'waiting', date: today, canUndoCheckIn: false });
  });

  it('checked-in patients reach their doctor in order; the doctor runs the visit', async () => {
    const later = await booking(doctorId, 90);
    const sooner = await booking(doctorId, 30);
    expect((await myDay(doctor)).nextId).toBeNull(); // booked, but nobody has arrived

    const checkedIn = await call(desk, 'post', `/front-desk/arrivals/${later}/check-in`).expect(200);
    expect(checkedIn.body.data.visit).toMatchObject({
      state: 'waiting',
      canCheckIn: false,
      canUndoCheckIn: true,
    });
    expect((await myDay(doctor)).nextId).toBe(later);
    await call(desk, 'post', `/front-desk/arrivals/${sooner}/check-in`).expect(200);
    expect((await myDay(doctor)).nextId).toBe(sooner); // appointment time decides, not who came first
    expect((await myDay(otherDoctor)).entries).toHaveLength(0);

    // Checked in by mistake: undone, and out of the doctor's queue again.
    await call(desk, 'post', `/front-desk/arrivals/${sooner}/undo-check-in`).expect(200);
    expect((await myDay(doctor)).nextId).toBe(later);

    await call(otherDoctor, 'post', `/appointments/${later}/call`).expect(404);
    await call(doctor, 'post', `/appointments/${later}/call`).expect(200);
    await call(desk, 'post', `/front-desk/arrivals/${later}/undo-check-in`).expect(400);
    expect((await deskToday()).visits.find((v: { id: string }) => v.id === later).state).toBe('with_doctor');
    await call(doctor, 'post', `/visits/${later}/finish`, { prescription }).expect(200);
    const done = (await deskToday()).visits.find((v: { id: string }) => v.id === later);
    expect(done.state).toBe('done');
    expect(JSON.stringify(done)).not.toContain('rescription');
  });

  it('without a reception the doctor checks in their own patients, and cannot cancel', async () => {
    const id = await booking(doctorId, 30);
    await call(doctor, 'patch', `/appointments/${id}/status`, { status: 'cancelled' }).expect(403);
    await call(otherDoctor, 'patch', `/appointments/${id}/status`, { status: 'checked_in' }).expect(404);
    await call(doctor, 'patch', `/appointments/${id}/status`, { status: 'checked_in' }).expect(200);
    await call(doctor, 'get', `/appointments/${id}`).expect(200);
    await call(otherDoctor, 'get', `/appointments/${id}`).expect(404);
    await call(doctor, 'get', '/appointments').expect(403); // not everybody's appointments
  });

  it('takes the fee at the counter once, with an invoice', async () => {
    const id = await booking(doctorId, 60);
    await call(desk, 'get', `/front-desk/arrivals/${id}/invoice.pdf`).expect(404);
    const paid = await call(desk, 'post', `/front-desk/arrivals/${id}/payment`, { method: 'upi' }).expect(
      200,
    );
    expect(paid.body.data.visit).toMatchObject({ payment: 'paid', fee: 500, state: 'expected' });
    const again = await call(desk, 'post', `/front-desk/arrivals/${id}/payment`, { method: 'cash' });
    expect([400, 409]).toContain(again.status);
    const invoice = await call(desk, 'get', `/front-desk/arrivals/${id}/invoice.pdf`).expect(200);
    expect(invoice.headers['content-type']).toBe('application/pdf');
    expect((await deskToday()).summary.unpaid).toBe(0);
  });

  it('a new walk-in is booked, checked in and paid in one step, and can later sign in', async () => {
    const mobile = newMobile();
    expect(
      (await call(desk, 'get', `/front-desk/patient?mobile=${mobile}`).expect(200)).body.data.patient,
    ).toBeNull();
    const noName = await call(desk, 'post', '/front-desk/walk-ins', { mobile, doctorId }).expect(400);
    expect(noName.body.error.details[0].path).toBe('name');

    const visit = (
      await call(desk, 'post', '/front-desk/walk-ins', {
        mobile,
        name: 'Vikram Walker',
        doctorId,
        paymentMethod: 'cash',
      }).expect(201)
    ).body.data.visit;
    expect(visit).toMatchObject({ name: 'Vikram Walker', state: 'waiting', payment: 'paid', token: 1 });
    expect((await myDay(doctor)).nextId).toBe(visit.id);
    await call(desk, 'post', '/front-desk/walk-ins', { mobile, doctorId }).expect(409); // already waiting

    const code = await requestCode(app, mobile);
    const signedIn = await request(app).post('/api/v1/auth/otp/verify').send({ mobile, code }).expect(200);
    expect(signedIn.body.data.user.name).toBe('Vikram Walker');
  });

  it('walk-ins: a known patient, their family, a free time, or the end of a full queue', async () => {
    const known = (await call(desk, 'get', `/front-desk/patient?mobile=${patientMobile}`).expect(200)).body
      .data.patient;
    expect(known).toEqual({ id: patient.id, name: 'Asha Rao', family: [] });

    const child = {
      mobile: patientMobile,
      newFamilyMember: { name: 'Mini Rao', relation: 'child' },
      doctorId,
    };
    const first = (await call(desk, 'post', '/front-desk/walk-ins', child).expect(201)).body.data.visit;
    expect(first).toMatchObject({ name: 'Mini Rao', bookedUnder: 'Asha Rao', payment: 'unpaid' });
    await call(desk, 'post', '/front-desk/walk-ins', child).expect(409);
    const { family } = (await call(desk, 'get', `/front-desk/patient?mobile=${patientMobile}`)).body.data
      .patient;
    expect(family).toHaveLength(1); // trying twice doesn't add the child twice

    // Nobody with an appointment is overtaken by someone who came without one.
    const booked = await booking(doctorId, 30);
    await call(desk, 'post', `/front-desk/arrivals/${booked}/check-in`).expect(200);
    const last = (
      await call(desk, 'post', '/front-desk/walk-ins', {
        mobile: newMobile(),
        name: 'Last One',
        doctorId,
      }).expect(201)
    ).body.data;
    const order = (await myDay(doctor)).entries.map((e: { id: string }) => e.id);
    expect(order.indexOf(last.id)).toBeGreaterThan(order.indexOf(booked));

    const working = (await call(desk, 'get', '/front-desk/doctors').expect(200)).body.data;
    expect(working).toHaveLength(1);
    expect(working[0]).toMatchObject({ id: doctorId, fee: 500, waiting: 3, nowServing: null });
    const time = working[0].freeTimes.at(-1) as string | undefined;
    if (time) {
      const walkIn = { mobile: newMobile(), name: 'Timed One', doctorId, time };
      const timed = (await call(desk, 'post', '/front-desk/walk-ins', walkIn).expect(201)).body.data.visit;
      expect(timed.time).toBe(time);
      await call(desk, 'post', '/front-desk/walk-ins', { ...walkIn, mobile: newMobile() }).expect(409);
    }
  });

  it("medical history is for the visit's doctor alone, and is the person's own", async () => {
    const past = await booking(otherDoctorId, -24 * 60, today, { notes: 'Fever' });
    await AppointmentModel.updateOne({ _id: past }, { status: 'checked_in' });
    await call(otherDoctor, 'post', `/visits/${past}/finish`, {
      prescription,
      notes: 'Private remark',
    }).expect(200);
    const member = (
      await call(patient, 'post', '/family', { name: 'Mini Rao', relation: 'child' }).expect(201)
    ).body.data;
    const now = await booking(doctorId, 60);
    const ofChild = await booking(doctorId, 90, today, { familyMemberId: member.id });

    const history = (await call(doctor, 'get', `/visits/${now}/history`).expect(200)).body.data;
    expect(history.patient).toMatchObject({ name: 'Asha Rao', bloodGroup: 'B+', age: expect.any(Number) });
    expect(history.visits).toHaveLength(1);
    expect(history.visits[0]).toMatchObject({
      doctor: { name: 'Dr. Ravi Shah' },
      reason: 'Fever',
      prescription: { diagnosis: 'Viral fever' },
    });
    expect(JSON.stringify(history)).not.toContain('Private remark'); // another doctor's own notes

    const child = (await call(doctor, 'get', `/visits/${ofChild}/history`).expect(200)).body.data;
    expect(child).toEqual({ patient: { name: 'Mini Rao' }, visits: [], reports: [] });

    await call(otherDoctor, 'get', `/visits/${now}/history`).expect(404);
    await call(admin, 'get', `/visits/${now}/history`).expect(403);
    await call(patient, 'get', `/visits/${now}/history`).expect(403);
  });
});
