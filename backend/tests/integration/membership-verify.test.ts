import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { MembershipModel } from '../../src/modules/memberships/membership.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

useTestDatabase();
const app = createApp();
const DAY = 86_400_000;
const MEMBER_NO = 'MEM-7K2P-9XQ4';

async function member(memberships: Array<Record<string, unknown>>) {
  const patient = await UserModel.create({
    name: 'Asha Rao',
    email: 'asha@example.com',
    phone: '+919812345678',
    role: 'patient',
  });
  for (const m of memberships)
    await MembershipModel.create({
      patientId: patient._id,
      planId: new Types.ObjectId(),
      memberNo: MEMBER_NO,
      name: 'Gold',
      price: 999,
      validityDays: 365,
      soldBy: 'patient',
      freeConsultations: 2,
      ...m,
    });
}

const verify = (memberNo: string) => request(app).get(`/api/v1/memberships/verify/${memberNo}`);

describe('verifying a member ID (the card QR link)', () => {
  it('shows status, tier and dates to anyone, and nothing personal', async () => {
    const now = Date.now();
    await member([
      { status: 'active', startsAt: new Date(now - 10 * DAY), endsAt: new Date(now + 20 * DAY) },
    ]);

    const res = await verify(MEMBER_NO).expect(200);
    expect(res.body.data).toEqual({
      memberNo: MEMBER_NO,
      status: 'active',
      plan: 'Gold',
      validFrom: expect.any(String),
      validUntil: expect.any(String),
    });
    const text = JSON.stringify(res.body);
    for (const secret of ['Asha', 'asha@example.com', '98123', 'patient', 'freeConsultations', '999'])
      expect(text).not.toContain(secret);

    // Typed by hand: any case, stray spaces.
    expect((await verify('mem-7k2p-9xq4').expect(200)).body.data.memberNo).toBe(MEMBER_NO);
  });

  it('says when it has expired, been cancelled, or is renewed', async () => {
    const now = Date.now();
    await member([
      { status: 'active', startsAt: new Date(now - 400 * DAY), endsAt: new Date(now - 35 * DAY) },
      // An "active" one past its end date before the sweep ran still reads as expired.
      { status: 'active', startsAt: new Date(now - 35 * DAY), endsAt: new Date(now - DAY) },
    ]);
    const expired = (await verify(MEMBER_NO).expect(200)).body.data;
    expect(expired.status).toBe('expired');
    expect(new Date(expired.validUntil).getTime()).toBeGreaterThan(now - 2 * DAY); // the latest one

    // A paid renewal waiting after the running one.
    await MembershipModel.deleteMany({});
    await UserModel.deleteMany({});
    await member([
      { status: 'active', startsAt: new Date(now - DAY), endsAt: new Date(now + 5 * DAY) },
      {
        status: 'active',
        startsAt: new Date(now + 5 * DAY),
        endsAt: new Date(now + 370 * DAY),
        name: 'Platinum',
      },
    ]);
    const renewed = (await verify(MEMBER_NO).expect(200)).body.data;
    expect(renewed).toMatchObject({ status: 'active', plan: 'Gold' });
    expect(new Date(renewed.renewedUntil).getTime()).toBeGreaterThan(now + 369 * DAY);

    // Cancelled by the hospital: valid until the day it was cancelled.
    await MembershipModel.deleteMany({});
    await UserModel.deleteMany({});
    const cancelledAt = new Date(now - 3 * DAY);
    await member([
      {
        status: 'cancelled',
        cancelledAt,
        startsAt: new Date(now - 30 * DAY),
        endsAt: new Date(now + 300 * DAY),
      },
    ]);
    const cancelled = (await verify(MEMBER_NO).expect(200)).body.data;
    expect(cancelled).toMatchObject({ status: 'cancelled', validUntil: cancelledAt.toISOString() });
  });

  it('only a renewal that has not started yet: shown as upcoming', async () => {
    const now = Date.now();
    await member([{ status: 'active', startsAt: new Date(now + 2 * DAY), endsAt: new Date(now + 30 * DAY) }]);
    expect((await verify(MEMBER_NO).expect(200)).body.data.status).toBe('upcoming');
  });

  it('never confirms an unpaid membership or an unknown or malformed ID', async () => {
    await member([
      { status: 'pending' },
      { status: 'cancelled' }, // abandoned at checkout: never paid
    ]);
    await verify(MEMBER_NO).expect(404);
    await verify('MEM-AAAA-BBBB').expect(404);
    await verify('not-an-id').expect(422);
    await verify('%7B%22%24ne%22%3A1%7D').expect(422); // {"$ne":1}
  });
});
