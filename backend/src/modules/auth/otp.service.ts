import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import { env } from '../../config/env.js';
import { AppError, ErrorCode } from '../../core/errors.js';
import { displayMobile } from '../../core/mobile.js';
import { isSmsDevMode, sendOtpSms } from '../../infra/sms.js';
import { settingsService } from '../settings/index.js';
import { OtpChallengeModel, type OtpChallenge, type OtpPurpose } from './otp.model.js';

/** How long a code works, how soon another may be sent, and the limits that stop guessing. */
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_RESEND_SECONDS = 30;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 5;
/** After the code, a new patient has this long to give their name and accept the terms. */
const SIGNUP_TTL_SECONDS = 15 * 60;

const hashCode = (mobile: string, purpose: OtpPurpose, code: string) =>
  createHmac('sha256', env.JWT_ACCESS_SECRET).update(`${purpose}:${mobile}:${code}`).digest('hex');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const codeError = (message: string) => AppError.badRequest(message, [{ path: 'code', message }]);

export interface OtpSent {
  mobile: string;
  expiresInSeconds: number;
  resendInSeconds: number;
  /** Development only (no SMS gateway yet): the code, so it can be entered. */
  devCode?: string;
}

export const otpService = {
  /** Texts a new 6-digit code, replacing any earlier one for this number and purpose. */
  async send(mobile: string, purpose: OtpPurpose): Promise<OtpSent> {
    const now = Date.now();
    const recent = await OtpChallengeModel.find({
      mobile,
      purpose,
      createdAt: { $gt: new Date(now - 60 * 60 * 1000) },
    })
      .sort({ createdAt: -1 })
      .select('createdAt')
      .lean<Pick<OtpChallenge, 'createdAt'>[]>()
      .exec();

    const wait = recent[0] ? Math.ceil(OTP_RESEND_SECONDS - (now - recent[0].createdAt.getTime()) / 1000) : 0;
    if (wait > 0) {
      throw new AppError(
        429,
        ErrorCode.RATE_LIMITED,
        `Please wait ${wait} seconds before asking for a new code`,
        {
          retryAfterSeconds: wait,
        },
      );
    }
    if (recent.length >= MAX_SENDS_PER_HOUR) {
      throw new AppError(
        429,
        ErrorCode.RATE_LIMITED,
        'Too many codes asked for this number. Try again in an hour.',
      );
    }

    // A configured test number, or every number with MOCK_OTP: a fixed code, and no SMS.
    const fixedCode = env.OTP_TEST_NUMBERS.get(mobile) ?? (env.MOCK_OTP ? env.MOCK_OTP_CODE : undefined);
    const code = fixedCode ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
    const challenge = await OtpChallengeModel.create({
      mobile,
      purpose,
      codeHash: hashCode(mobile, purpose, code),
      expiresAt: new Date(now + OTP_TTL_SECONDS * 1000),
    });
    // Two requests at the same moment both pass the check above: only the first one sends.
    const other = await OtpChallengeModel.exists({
      _id: { $lt: challenge._id },
      mobile,
      purpose,
      createdAt: { $gt: new Date(now - OTP_RESEND_SECONDS * 1000) },
    }).exec();
    if (other) {
      await OtpChallengeModel.deleteOne({ _id: challenge._id }).exec();
      throw new AppError(
        429,
        ErrorCode.RATE_LIMITED,
        `Please wait ${OTP_RESEND_SECONDS} seconds before asking for a new code`,
        { retryAfterSeconds: OTP_RESEND_SECONDS },
      );
    }
    try {
      if (!fixedCode) await sendOtpSms(mobile, code, await settingsService.hospitalName());
    } catch (error) {
      await OtpChallengeModel.deleteOne({ _id: challenge._id }).exec();
      throw error;
    }
    return {
      mobile: displayMobile(mobile),
      expiresInSeconds: OTP_TTL_SECONDS,
      resendInSeconds: OTP_RESEND_SECONDS,
      ...(isSmsDevMode() && { devCode: code }),
    };
  },

  /**
   * Checks the code against the latest one sent. Right: it is used up. Wrong: counted, and after
   * five wrong tries that code stops working.
   */
  async verify(mobile: string, purpose: OtpPurpose, code: string): Promise<OtpChallenge> {
    const challenge = await OtpChallengeModel.findOne({ mobile, purpose })
      .sort({ createdAt: -1 })
      .lean<OtpChallenge>()
      .exec();
    if (!challenge || challenge.verifiedAt || challenge.expiresAt.getTime() < Date.now()) {
      throw codeError('This code has expired. Ask for a new one.');
    }
    // Every try is counted before the code is checked, in one step: guesses sent at the same
    // moment can't all slip in under the limit.
    const counted = await OtpChallengeModel.findOneAndUpdate(
      { _id: challenge._id, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true },
    )
      .lean<OtpChallenge>()
      .exec();
    if (!counted) throw codeError('Too many wrong tries. Ask for a new code.');

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const given = Buffer.from(hashCode(mobile, purpose, code), 'hex');
    if (!timingSafeEqual(expected, given)) {
      const left = MAX_ATTEMPTS - counted.attempts;
      throw codeError(
        left > 0
          ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : 'Too many wrong tries. Ask for a new code.',
      );
    }

    // Used once: a second request with the same code finds it already verified.
    const used = await OtpChallengeModel.findOneAndUpdate(
      { _id: challenge._id, verifiedAt: { $exists: false } },
      { verifiedAt: new Date() },
      { new: true },
    )
      .lean<OtpChallenge>()
      .exec();
    if (!used) throw codeError('This code has expired. Ask for a new one.');
    return used;
  },

  /** A verified new number: a one-time token to finish signing up with. */
  async issueSignupToken(challengeId: OtpChallenge['_id']) {
    const token = randomBytes(32).toString('base64url');
    await OtpChallengeModel.updateOne(
      { _id: challengeId },
      {
        signupTokenHash: hashToken(token),
        signupExpiresAt: new Date(Date.now() + SIGNUP_TTL_SECONDS * 1000),
      },
    ).exec();
    return token;
  },

  /** The verified mobile a sign-up token stands for (still valid; not used up). */
  async peekSignupToken(token: string): Promise<string> {
    const challenge = await OtpChallengeModel.findOne({
      signupTokenHash: hashToken(token),
      signupExpiresAt: { $gt: new Date() },
    })
      .lean<OtpChallenge>()
      .exec();
    if (!challenge) {
      throw AppError.badRequest('Your sign-up took too long. Please enter your mobile number again.');
    }
    return challenge.mobile;
  },

  /** Uses a sign-up token up, once its account exists. */
  async consumeSignupToken(token: string): Promise<void> {
    await OtpChallengeModel.updateOne(
      { signupTokenHash: hashToken(token) },
      { $unset: { signupTokenHash: 1, signupExpiresAt: 1 } },
    ).exec();
  },
};
