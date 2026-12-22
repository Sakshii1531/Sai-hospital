import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/index.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { requestCode } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

useTestDatabase();
const app = createApp();
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

async function signIn(path: string, email: string, password = 'password123') {
  return request(app).post(`/api/v1/auth${path}`).send({ email, password });
}

describe('Roles & permissions', () => {
  let superAdmin: string;

  beforeEach(async () => {
    await UserModel.create({
      name: 'Root',
      email: 'root@example.com',
      role: 'admin',
      passwordHash: await hashPassword('password123'),
    });
    const res = await signIn('/admin/login', 'root@example.com');
    expect(res.status).toBe(200);
    expect(res.body.data.access.role).toMatchObject({ name: 'Super Admin', isSuperAdmin: true });
    expect(res.body.data.access.permissions).toContain('roles.manage');
    superAdmin = res.body.data.accessToken as string;
  });

  async function createReceptionist() {
    const role = await request(app)
      .post('/api/v1/roles')
      .set(as(superAdmin))
      .send({ name: 'Receptionist', permissions: ['appointments.manage'] });
    expect(role.status).toBe(201);
    // "manage" brings the module's "view" with it.
    expect(role.body.data.permissions).toEqual(['appointments.view', 'appointments.manage']);

    const staff = await request(app).post('/api/v1/staff').set(as(superAdmin)).send({
      name: 'Riya Desk',
      email: 'desk@example.com',
      password: 'password123',
      roleId: role.body.data.id,
    });
    expect(staff.status).toBe(201);
    expect(staff.body.data).toMatchObject({ role: 'admin', roleId: role.body.data.id });
    return { roleId: role.body.data.id as string, staffId: staff.body.data.id as string };
  }

  it('staff sign in with their role and only reach what it allows', async () => {
    await createReceptionist();
    const login = await signIn('/admin/login', 'desk@example.com');
    expect(login.status).toBe(200);
    expect(login.body.data.access).toEqual({
      role: { id: expect.any(String), name: 'Receptionist', isSuperAdmin: false },
      permissions: ['appointments.view', 'appointments.manage'],
    });
    const token = login.body.data.accessToken as string;

    expect((await request(app).get('/api/v1/appointments').set(as(token))).status).toBe(200);
    expect((await request(app).get('/api/v1/payments').set(as(token))).status).toBe(403);
    expect((await request(app).get('/api/v1/reports/summary').set(as(token))).status).toBe(403);
    expect((await request(app).get('/api/v1/roles').set(as(token))).status).toBe(403);
    expect((await request(app).patch('/api/v1/settings').set(as(token)).send({})).status).toBe(403);
    // Patient lookup for booking at the desk is allowed.
    expect((await request(app).get('/api/v1/users?role=patient').set(as(token))).status).toBe(200);
  });

  it('a new role takes effect at the next sign-in, and old sessions end', async () => {
    const { staffId } = await createReceptionist();
    const accountant = await request(app)
      .post('/api/v1/roles')
      .set(as(superAdmin))
      .send({ name: 'Accountant', permissions: ['payments.view', 'reports.view'] });

    const first = await signIn('/admin/login', 'desk@example.com');
    const cookie = first.headers['set-cookie'] as unknown as string[];

    const moved = await request(app)
      .patch(`/api/v1/staff/${staffId}`)
      .set(as(superAdmin))
      .send({ roleId: accountant.body.data.id });
    expect(moved.status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);

    const again = await signIn('/admin/login', 'desk@example.com');
    expect(again.body.data.access.permissions).toEqual(['payments.view', 'reports.view']);
    const token = again.body.data.accessToken as string;
    expect((await request(app).get('/api/v1/payments').set(as(token))).status).toBe(200);
    expect((await request(app).get('/api/v1/appointments').set(as(token))).status).toBe(403);
  });

  it('patients cannot use the admin sign-in, and sign-up only creates patients', async () => {
    const mobile = '9876543210';
    const code = await requestCode(app, mobile);
    const { signupToken } = (await request(app).post('/api/v1/auth/otp/verify').send({ mobile, code })).body
      .data;
    const reg = await request(app)
      .post('/api/v1/auth/otp/complete-signup')
      .send({ signupToken, name: 'Pat', email: 'pat@example.com', acceptTerms: true, role: 'admin' });
    expect(reg.body.data.user.role).toBe('patient');
    expect(reg.body.data.access).toEqual({ role: null, permissions: [] });
    expect((await signIn('/admin/login', 'pat@example.com')).status).toBe(403);
    const patient = reg.body.data.accessToken as string;
    expect((await request(app).get('/api/v1/appointments').set(as(patient))).status).toBe(403);
  });

  it('disabled staff cannot sign in', async () => {
    const { staffId } = await createReceptionist();
    await request(app).patch(`/api/v1/staff/${staffId}`).set(as(superAdmin)).send({ isActive: false });
    expect((await signIn('/admin/login', 'desk@example.com')).status).toBe(403);
  });

  it('nobody grants more than they have, and the last Super Admin stays', async () => {
    const manager = await request(app)
      .post('/api/v1/roles')
      .set(as(superAdmin))
      .send({ name: 'Staff manager', permissions: ['users.manage', 'roles.manage', 'appointments.view'] });
    await request(app).post('/api/v1/staff').set(as(superAdmin)).send({
      name: 'Mona Manager',
      email: 'manager@example.com',
      password: 'password123',
      roleId: manager.body.data.id,
    });
    const token = (await signIn('/admin/login', 'manager@example.com')).body.data.accessToken as string;

    const escalate = await request(app)
      .post('/api/v1/roles')
      .set(as(token))
      .send({ name: 'Sneaky', permissions: ['payments.manage'] });
    expect(escalate.status).toBe(403);
    const ok = await request(app)
      .post('/api/v1/roles')
      .set(as(token))
      .send({ name: 'Viewer', permissions: ['appointments.view'] });
    expect(ok.status).toBe(201);

    const roles = await request(app).get('/api/v1/roles').set(as(token));
    const superRole = (roles.body.data as { id: string; isSuperAdmin: boolean }[]).find(
      (r) => r.isSuperAdmin,
    )!;
    const promote = await request(app).post('/api/v1/staff').set(as(token)).send({
      name: 'Evil',
      email: 'evil@example.com',
      password: 'password123',
      roleId: superRole.id,
    });
    expect(promote.status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/roles/${superRole.id}`)
          .set(as(superAdmin))
          .send({ name: 'Renamed' })
      ).status,
    ).toBe(403);

    const root = await UserModel.findOne({ email: 'root@example.com' }).lean();
    const disableRoot = await request(app)
      .patch(`/api/v1/staff/${root!._id.toString()}`)
      .set(as(token))
      .send({ isActive: false });
    expect(disableRoot.status).toBe(403); // more permissions than the manager
  });

  it('a role in use cannot be deleted', async () => {
    const { roleId } = await createReceptionist();
    expect((await request(app).delete(`/api/v1/roles/${roleId}`).set(as(superAdmin))).status).toBe(409);
  });
});
