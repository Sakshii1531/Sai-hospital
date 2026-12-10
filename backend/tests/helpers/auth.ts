import type { Express } from 'express';
import request from 'supertest';

import { OtpChallengeModel } from '../../src/modules/auth/otp.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';

let nextMobile = 7_000_000_000;
/** A fresh valid Indian mobile for each test account. */
export const newMobile = () => String(nextMobile++);

/** Asks for a sign-in code and returns it (tests run without an SMS gateway, so it comes back). */
export async function requestCode(app: Express, mobile: string) {
  // A fresh start for this number, so the 30-second resend wait never slows a test.
  await OtpChallengeModel.deleteMany({ mobile });
  const sent = await request(app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
  return sent.body.data.devCode as string;
}

/**
 * Signs in an account a test created: patients with their mobile and a texted code (a mobile is
 * given to them if they have none), staff with email and password on the admin sign-in.
 */
export async function signIn(app: Express, email: string, password = 'password123') {
  const user = await UserModel.findOne({ email }).lean().exec();
  if (user?.role === 'patient') {
    const mobile = user.mobile ?? newMobile();
    if (!user.mobile) await UserModel.updateOne({ _id: user._id }, { mobile }).exec();
    const code = await requestCode(app, mobile);
    return request(app).post('/api/v1/auth/otp/verify').send({ mobile, code });
  }
  return request(app).post('/api/v1/auth/admin/login').send({ email, password });
}
