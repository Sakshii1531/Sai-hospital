import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { inboxService } from '../../src/modules/inbox/index.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

/**
 * The read-one, update and delete endpoints of the catalogue and the admin panel's accounts,
 * each answered with what the screen needs. Every body is also checked against the documented
 * schema by tests/setup/api-contract.ts.
 */
useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const ISO = /^\d{4}-\d{2}-\d{2}T/;
const unknownId = '0123456789abcdef01234567';

describe('catalogue and admin accounts', () => {
  let admin: Who;
  let patient: Who;

  const call = (who: Who | null, method: Method, path: string, body?: object) => {
    const req = request(app)[method](`/api/v1${path}`);
    if (who) void req.set({ Authorization: `Bearer ${who.token}` });
    return body ? req.send(body) : req;
  };
  const login = async (email: string, password = 'password123'): Promise<Who> => {
    const res = await signIn(app, email, password);
    expect(res.status).toBe(200);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const make = async (path: string, body: object) =>
    (await call(admin, 'post', path, body).expect(201)).body.data;

  beforeEach(async () => {
    const passwordHash = await hashPassword('password123');
    await UserModel.create({ name: 'Root Admin', email: 'root@example.com', role: 'admin', passwordHash });
    await UserModel.create({ name: 'Asha Rao', email: 'asha@example.com', role: 'patient', passwordHash });
    admin = await login('root@example.com');
    patient = await login('asha@example.com');
  });

  describe('roles', () => {
    it('lists the permission catalogue by module', async () => {
      const res = await call(admin, 'get', '/roles/permissions').expect(200);
      expect(res.body.success).toBe(true);
      const modules = res.body.data as { module: string; label: string; permissions: { key: string }[] }[];
      expect(modules.length).toBeGreaterThan(5);
      const users = modules.find((m) => m.permissions.some((p) => p.key === 'users.manage'));
      expect(users).toMatchObject({ module: expect.any(String), label: expect.any(String) });
      expect(users!.permissions).toContainEqual({ key: 'users.view', label: expect.any(String) });
      await call(patient, 'get', '/roles/permissions').expect(403);
      await call(null, 'get', '/roles/permissions').expect(401);
    });

    it('reads, renames and deletes a role nobody has', async () => {
      const role = await make('/roles', { name: 'Auditor', permissions: ['payments.view'] });

      const one = await call(admin, 'get', `/roles/${role.id}`).expect(200);
      expect(one.body.data).toEqual({
        id: role.id,
        name: 'Auditor',
        permissions: ['payments.view'],
        isSuperAdmin: false,
        userCount: 0,
        createdAt: expect.stringMatching(ISO),
        updatedAt: expect.stringMatching(ISO),
      });

      const renamed = await call(admin, 'patch', `/roles/${role.id}`, {
        name: 'Finance auditor',
        description: 'Reads payments and reports',
        permissions: ['payments.view', 'reports.view'],
      }).expect(200);
      expect(renamed.body.data).toMatchObject({
        id: role.id,
        name: 'Finance auditor',
        description: 'Reads payments and reports',
        permissions: ['payments.view', 'reports.view'],
      });
      await call(admin, 'patch', `/roles/${role.id}`, {}).expect(422);

      await call(patient, 'delete', `/roles/${role.id}`).expect(403);
      const removed = await call(admin, 'delete', `/roles/${role.id}`);
      expect(removed.status).toBe(204);
      expect(removed.body).toEqual({});
      await call(admin, 'get', `/roles/${role.id}`).expect(404);
      await call(admin, 'delete', `/roles/${role.id}`).expect(404);
      await call(admin, 'get', '/roles/not-an-id').expect(422);
    });
  });

  describe('staff accounts', () => {
    let roleId: string;
    let staffId: string;
    beforeEach(async () => {
      roleId = (await make('/roles', { name: 'Accountant', permissions: ['payments.view'] })).id;
      staffId = (
        await make('/staff', {
          name: 'Kiran Accounts',
          email: 'kiran@example.com',
          password: 'password123',
          roleId,
          phone: '+91 98765 43210',
        })
      ).id;
    });

    it('lists staff with search and role filters, never patients', async () => {
      const all = await call(admin, 'get', '/staff').expect(200);
      expect(all.body.meta).toEqual({ page: 1, limit: expect.any(Number), total: 2, totalPages: 1 });
      const emails = (all.body.data as { email: string }[]).map((u) => u.email).sort();
      expect(emails).toEqual(['kiran@example.com', 'root@example.com']);

      const byRole = await call(admin, 'get', `/staff?roleId=${roleId}`).expect(200);
      expect(byRole.body.data).toHaveLength(1);
      expect(byRole.body.data[0]).toMatchObject({
        id: staffId,
        name: 'Kiran Accounts',
        email: 'kiran@example.com',
        role: 'admin',
        roleId,
        isActive: true,
      });
      expect(byRole.body.data[0]).not.toHaveProperty('passwordHash');

      const search = await call(admin, 'get', '/staff?search=kiran').expect(200);
      expect(search.body.meta.total).toBe(1);
      expect((await call(admin, 'get', '/staff?search=nobody').expect(200)).body).toMatchObject({
        data: [],
        meta: { total: 0 },
      });
      await call(admin, 'get', '/staff?roleId=nope').expect(422);
      await call(patient, 'get', '/staff').expect(403);
    });

    it('reads one account, and not a patient as staff', async () => {
      const one = await call(admin, 'get', `/staff/${staffId}`).expect(200);
      expect(one.body.data).toMatchObject({
        id: staffId,
        name: 'Kiran Accounts',
        email: 'kiran@example.com',
        roleId,
        isActive: true,
      });
      await call(admin, 'get', `/staff/${patient.id}`).expect(404);
      await call(admin, 'get', `/staff/${unknownId}`).expect(404);
    });

    it('sets a new password, which signs them out everywhere', async () => {
      const before = await signIn(app, 'kiran@example.com');
      const cookie = before.headers['set-cookie'] as unknown as string[];
      const res = await call(admin, 'post', `/staff/${staffId}/password`, { password: 'new-password-1' });
      expect(res.status).toBe(204);
      expect(res.body).toEqual({});

      // Their sessions end: the refresh cookie is revoked (access tokens just run out).
      await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
      expect((await signIn(app, 'kiran@example.com', 'password123')).status).toBe(401);
      await login('kiran@example.com', 'new-password-1');

      await call(admin, 'post', `/staff/${staffId}/password`, { password: 'short' }).expect(422);
      await call(admin, 'post', `/staff/${admin.id}/password`, { password: 'new-password-1' }).expect(400);
      await call(admin, 'post', `/staff/${unknownId}/password`, { password: 'new-password-1' }).expect(404);
      await call(patient, 'post', `/staff/${staffId}/password`, { password: 'new-password-1' }).expect(403);
    });
  });

  describe('patients', () => {
    it('opens one patient for staff who look patients up', async () => {
      const one = await call(admin, 'get', `/users/${patient.id}`).expect(200);
      expect(one.body.data).toMatchObject({ id: patient.id, name: 'Asha Rao', role: 'patient' });
      expect(one.body.data).not.toHaveProperty('passwordHash');
      await call(admin, 'get', `/users/${unknownId}`).expect(404);
      await call(patient, 'get', `/users/${patient.id}`).expect(403);
    });

    it('sets and removes their own photo', async () => {
      const set = await call(patient, 'put', '/users/me/photo').attach('photo', png, 'me.png').expect(200);
      expect(set.body.data).toMatchObject({ id: patient.id, photoUrl: expect.stringMatching(/\.png$/) });
      expect((await call(patient, 'get', '/users/me').expect(200)).body.data.photoUrl).toBe(
        set.body.data.photoUrl,
      );

      await call(patient, 'put', '/users/me/photo')
        .attach('photo', Buffer.from('%PDF-1.4'), 'x.pdf')
        .expect(400);
      await call(patient, 'put', '/users/me/photo').expect(400);
      await call(null, 'put', '/users/me/photo').attach('photo', png, 'me.png').expect(401);

      const removed = await call(patient, 'delete', '/users/me/photo').expect(200);
      expect(removed.body.data).not.toHaveProperty('photoUrl');
      await call(null, 'delete', '/users/me/photo').expect(401);
    });
  });

  describe('catalogue records, one at a time', () => {
    let branchId: string;
    beforeEach(async () => {
      branchId = (
        await make('/branches', {
          name: 'Sai Hospital Main',
          code: 'main',
          address: '12 MG Road',
          city: 'Pune',
          phone: '+91 20 1234 5678',
        })
      ).id;
    });

    it('branch', async () => {
      const one = await call(null, 'get', `/branches/${branchId}`).expect(200);
      expect(one.body.data).toMatchObject({
        id: branchId,
        name: 'Sai Hospital Main',
        code: 'MAIN',
        city: 'Pune',
        isActive: true,
      });
      await call(null, 'get', `/branches/${unknownId}`).expect(404);
    });

    it('department: read, update, and hidden from the public once inactive', async () => {
      const dept = await make('/departments', { name: 'Cardiology' });
      const one = await call(null, 'get', `/departments/${dept.id}`).expect(200);
      expect(one.body.data).toMatchObject({ id: dept.id, name: 'Cardiology', isActive: true });

      const listed = await call(null, 'get', '/departments').expect(200);
      expect(listed.body.data.map((d: { id: string }) => d.id)).toContain(dept.id);
      expect(listed.body.meta).toMatchObject({ page: 1, total: 1 });

      const updated = await call(admin, 'patch', `/departments/${dept.id}`, {
        name: 'Heart Care',
        isActive: false,
      }).expect(200);
      expect(updated.body.data).toMatchObject({ id: dept.id, name: 'Heart Care', isActive: false });
      await call(null, 'get', `/departments/${dept.id}`).expect(404);
      expect((await call(admin, 'get', `/departments/${dept.id}`).expect(200)).body.data.name).toBe(
        'Heart Care',
      );

      await call(patient, 'patch', `/departments/${dept.id}`, { name: 'X Ray' }).expect(403);
      await call(admin, 'patch', `/departments/${unknownId}`, { name: 'X Ray' }).expect(404);
    });

    it('diagnostic test: read and update', async () => {
      const test = await make('/diagnostics/tests', {
        name: 'Complete blood count',
        code: 'CBC',
        category: 'Pathology',
        price: 400,
        sampleType: 'Blood (EDTA)',
        turnaroundHours: 12,
        branchIds: [branchId],
      });
      const one = await call(null, 'get', `/diagnostics/tests/${test.id}`).expect(200);
      expect(one.body.data).toMatchObject({
        id: test.id,
        name: 'Complete blood count',
        code: 'CBC',
        price: 400,
      });

      const updated = await call(admin, 'patch', `/diagnostics/tests/${test.id}`, {
        price: 450,
        fastingHours: 8,
      }).expect(200);
      expect(updated.body.data).toMatchObject({ id: test.id, price: 450, fastingHours: 8 });
      expect((await call(null, 'get', '/diagnostics/tests').expect(200)).body.data[0]).toMatchObject({
        id: test.id,
        price: 450,
      });

      await call(admin, 'patch', `/diagnostics/tests/${test.id}`, { price: -1 }).expect(422);
      await call(patient, 'patch', `/diagnostics/tests/${test.id}`, { price: 1 }).expect(403);
      await call(null, 'get', `/diagnostics/tests/${unknownId}`).expect(404);
    });

    it('membership plan', async () => {
      const plan = await make('/memberships/plans', {
        name: 'Gold',
        price: 1999,
        validityDays: 365,
        benefits: [{ key: 'consultation_discount', type: 'percent', value: 20 }],
      });
      const one = await call(null, 'get', `/memberships/plans/${plan.id}`).expect(200);
      expect(one.body.data).toMatchObject({
        id: plan.id,
        name: 'Gold',
        price: 1999,
        validityDays: 365,
        benefits: [expect.objectContaining({ key: 'consultation_discount', type: 'percent', value: 20 })],
      });
      const listed = await call(null, 'get', '/memberships/plans').expect(200);
      expect(listed.body.data.map((p: { id: string }) => p.id)).toEqual([plan.id]);
      await call(null, 'get', `/memberships/plans/${unknownId}`).expect(404);
    });

    it('FAQ, banner and review', async () => {
      const faq = await make('/faqs', {
        question: 'Do you accept insurance?',
        answer: 'Yes, most insurers.',
      });
      expect((await call(null, 'get', `/faqs/${faq.id}`).expect(200)).body.data).toMatchObject({
        id: faq.id,
        question: 'Do you accept insurance?',
        answer: 'Yes, most insurers.',
        isActive: true,
      });
      await call(null, 'get', `/faqs/${unknownId}`).expect(404);

      const banner = (
        await call(admin, 'post', '/banners')
          .field('title', 'Free check-up camp')
          .attach('image', png, 'banner.png')
          .expect(201)
      ).body.data;
      expect((await call(null, 'get', `/banners/${banner.id}`).expect(200)).body.data).toMatchObject({
        id: banner.id,
        title: 'Free check-up camp',
        imageUrl: expect.any(String),
        isActive: true,
      });
      await call(null, 'get', `/banners/${unknownId}`).expect(404);

      const review = await make('/reviews', {
        name: 'Priya S',
        rating: 5,
        text: 'Kind staff and a quick appointment.',
      });
      expect((await call(null, 'get', `/reviews/${review.id}`).expect(200)).body.data).toMatchObject({
        id: review.id,
        name: 'Priya S',
        rating: 5,
        text: 'Kind staff and a quick appointment.',
      });
      await call(null, 'get', `/reviews/${unknownId}`).expect(404);
    });
  });

  describe('website pictures', () => {
    for (const [path, field] of [
      ['/settings/hero-image', 'heroImageUrl'],
      ['/settings/faq-image', 'faqImageUrl'],
    ] as const) {
      it(`${path}: set and removed by content admins`, async () => {
        const set = await call(admin, 'put', path).attach('image', png, 'picture.png').expect(200);
        expect(set.body.data[field]).toMatch(/\.png$/);
        expect((await call(null, 'get', '/settings').expect(200)).body.data[field]).toBe(
          set.body.data[field],
        );

        await call(admin, 'put', path).attach('image', Buffer.from('not an image'), 'x.txt').expect(400);
        await call(patient, 'put', path).attach('image', png, 'picture.png').expect(403);
        await call(null, 'delete', path).expect(401);

        const removed = await call(admin, 'delete', path).expect(200);
        expect(removed.body.data).not.toHaveProperty(field);
        expect((await call(null, 'get', '/settings').expect(200)).body.data).not.toHaveProperty(field);
      });
    }
  });

  describe('notifications', () => {
    it('marks one read, then all, and counts what is left', async () => {
      const send = (title: string) =>
        inboxService.notify({ userId: patient.id, event: 'test', title, body: `${title} body` });
      await send('First');
      await send('Second');
      await send('Third');

      expect((await call(patient, 'get', '/inbox/unread-count').expect(200)).body.data).toEqual({
        unread: 3,
      });
      const inbox = await call(patient, 'get', '/inbox').expect(200);
      expect(inbox.body.meta.total).toBe(3);
      const newest = inbox.body.data[0];
      expect(newest).toMatchObject({ title: 'Third', body: 'Third body', read: false });

      const read = await call(patient, 'post', `/inbox/${newest.id}/read`).expect(200);
      expect(read.body.data).toMatchObject({ id: newest.id, read: true });
      expect((await call(patient, 'get', '/inbox/unread-count').expect(200)).body.data).toEqual({
        unread: 2,
      });
      expect((await call(patient, 'get', '/inbox?unread=true').expect(200)).body.meta.total).toBe(2);

      // Someone else's message is not theirs to read.
      await call(admin, 'post', `/inbox/${newest.id}/read`).expect(404);

      const all = await call(patient, 'post', '/inbox/read-all').expect(200);
      expect(all.body.data).toEqual({ unread: 0 });
      await call(null, 'post', '/inbox/read-all').expect(401);
      await call(null, 'get', '/inbox/unread-count').expect(401);
      await call(null, 'get', '/inbox').expect(401);
    });

    it('lists failed deliveries for admins and retries them', async () => {
      const failed = await InboxModel.create({
        userId: patient.id,
        event: 'appointment.booked',
        title: 'Appointment booked',
        body: 'See you soon',
        deliveries: [
          { channel: 'in_app', status: 'sent', attempts: 1 },
          { channel: 'email', status: 'failed', attempts: 1, error: 'SMTP timeout' },
        ],
      });
      const id = failed._id.toString();

      const list = await call(admin, 'get', '/inbox/deliveries').expect(200);
      expect(list.body.meta.total).toBe(1);
      expect(list.body.data[0]).toMatchObject({
        id,
        title: 'Appointment booked',
        user: { id: patient.id, name: 'Asha Rao', email: 'asha@example.com' },
        deliveries: expect.arrayContaining([
          expect.objectContaining({ channel: 'email', status: 'failed', error: 'SMTP timeout' }),
        ]),
      });
      expect((await call(admin, 'get', '/inbox/deliveries?status=sent').expect(200)).body.meta.total).toBe(0);
      const total = async (query: string) =>
        (await call(admin, 'get', `/inbox/deliveries?${query}`).expect(200)).body.meta.total;
      expect(await total('channel=email&topic=appointment')).toBe(1);
      expect(await total('channel=push')).toBe(0);
      expect(await total('topic=lab_order')).toBe(0);
      await call(admin, 'get', '/inbox/deliveries?channel=in_app').expect(422);
      await call(patient, 'get', '/inbox/deliveries').expect(403);

      // Tests have no mail server: the retry records that rather than failing again.
      const retried = await call(admin, 'post', `/inbox/${id}/retry`).expect(200);
      const email = retried.body.data.deliveries.find((d: { channel: string }) => d.channel === 'email');
      expect(email).toMatchObject({
        status: 'skipped',
        error: expect.stringContaining('Email is not configured'),
      });
      await call(admin, 'post', `/inbox/${id}/retry`).expect(400);
      await call(admin, 'post', `/inbox/${unknownId}/retry`).expect(404);
      await call(patient, 'post', `/inbox/${id}/retry`).expect(403);
    });
  });

  describe('public pages without an account', () => {
    it('reject a bad query instead of ignoring it', async () => {
      for (const path of [
        '/branches',
        '/departments',
        '/diagnostics/tests',
        '/faqs',
        '/banners',
        '/reviews',
        '/blogs',
      ]) {
        const res = await call(null, 'get', `${path}?page=0`).expect(422);
        expect(res.body).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } });
      }
    });
  });
});
