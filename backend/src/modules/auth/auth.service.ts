import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { Panel } from '../../config/constants.js';
import { env } from '../../config/env.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { TERMS_VERSION } from '../../core/legal.js';
import { logger } from '../../core/logger.js';
import { sendMail } from '../../infra/mailer.js';
import { displayMobile } from '../../core/mobile.js';
import { pushService } from '../inbox/index.js';
import { notificationService } from '../notifications/index.js';
import { roleService, type AccessDto } from '../roles/index.js';
import { settingsService } from '../settings/index.js';
import { userService, type UserDto } from '../users/index.js';
import type {
  ChangePasswordInput,
  CompleteSignupInput,
  ForgotPasswordInput,
  LoginInput,
  RequestOtpInput,
  ResetPasswordInput,
  VerifyOtpInput,
} from './auth.validators.js';
import { otpService } from './otp.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { sessionRepository } from './session.repository.js';

export interface ClientContext {
  userAgent?: string;
  ip?: string;
}

export interface AuthResult {
  user: UserDto;
  /** The admin role and permissions this session was issued with (none for patients). */
  access: AccessDto;
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
// Made with the same BCRYPT_ROUNDS as real ones, or it would answer faster.
const dummyHash = hashPassword(randomBytes(16).toString('hex'));

const hashResetToken = (token: string) => createHash('sha256').update(token).digest('hex');

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** The password reset email: a plain-text and a simple HTML version with the one-time link. */
function resetEmail(name: string, link: string, hospital: string) {
  const minutes = env.PASSWORD_RESET_TTL_MINUTES;
  const safeName = escapeHtml(name.split(' ')[0] ?? name);
  const safeHospital = escapeHtml(hospital);
  return {
    subject: `Reset your ${hospital} password`,
    text: [
      `Hi ${name.split(' ')[0]},`,
      '',
      `We received a request to reset the password of your ${hospital} account.`,
      `Open this link to choose a new password (valid for ${minutes} minutes):`,
      link,
      '',
      "If you didn't ask for this, you can ignore this email: your password stays the same.",
    ].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
  <h2 style="color:#1e5059">Reset your password</h2>
  <p>Hi ${safeName},</p>
  <p>We received a request to reset the password of your ${safeHospital} account.</p>
  <p><a href="${link}" style="display:inline-block;background:#1e5059;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Choose a new password</a></p>
  <p style="color:#64748b;font-size:13px">This link is valid for ${minutes} minutes and works once.
  If you didn't ask for this, you can ignore this email: your password stays the same.</p>
</div>`,
  };
}

const sessionExpired = () => AppError.unauthorized('Session expired, please log in again');

/** Signs the account out on every device, where its notifications stop too. */
async function endAllSessions(userId: string) {
  // Noted first: a device signed out here that asks again is then just refused, not taken for a thief.
  await userService.setSessionsEnded(userId);
  await sessionRepository.deleteAllForUser(userId);
  await pushService.forgetUser(userId);
}

/** Starts a new session: a fresh access token plus a refresh token tied to a stored `jti`. */
async function issueTokens(
  user: UserDto,
  client: ClientContext,
  family: string = randomUUID(),
): Promise<AuthResult> {
  const access = await roleService.resolveAccess(user);
  const refresh = signRefreshToken(user.id);
  await sessionRepository.create({
    userId: user.id,
    jti: refresh.jti,
    family,
    expiresAt: refresh.expiresAt,
    ...client,
  });
  return {
    user,
    access,
    accessToken: signAccessToken({ id: user.id, role: user.role, permissions: access.permissions }),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
  };
}

export type VerifyOtpResult =
  ({ status: 'signed_in' } & AuthResult) | { status: 'new_user'; signupToken: string; mobile: string };

export const authService = {
  /** Patients, step 1: text a sign-in code. The answer is the same whether or not the number has an account. */
  requestOtp({ mobile }: RequestOtpInput) {
    return otpService.send(mobile, 'sign_in');
  },

  /**
   * Patients, step 2: the code. A number with an account (or an older account with it as the
   * profile phone) is signed in; a new number gets a token to finish signing up with.
   */
  async verifyOtp({ mobile, code }: VerifyOtpInput, client: ClientContext): Promise<VerifyOtpResult> {
    const challenge = await otpService.verify(mobile, 'sign_in', code);
    const user = await userService.findPatientForMobile(mobile, displayMobile(mobile));
    if (!user) {
      return {
        status: 'new_user',
        signupToken: await otpService.issueSignupToken(challenge._id),
        mobile: displayMobile(mobile),
      };
    }
    if (user.role !== 'patient') {
      throw AppError.forbidden('Hospital staff sign in to the admin panel with their email.');
    }
    if (!user.isActive) throw AppError.forbidden('This account has been disabled');
    return { status: 'signed_in', ...(await issueTokens(user, client)) };
  },

  /** Patients, step 3 (new number only): their name, an optional email, and the terms. */
  async completeSignup(input: CompleteSignupInput, client: ClientContext) {
    // Used up only once the account exists: a failed attempt (an email already in use...) can be
    // corrected and sent again. Sending it twice can't make two accounts: the mobile is unique.
    const mobile = await otpService.peekSignupToken(input.signupToken);
    const user = await userService.create({
      name: input.name,
      mobile,
      phone: displayMobile(mobile),
      ...(input.email && { email: input.email }),
      role: 'patient',
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
    });
    await otpService.consumeSignupToken(input.signupToken);
    if (user.email) notificationService.sendWelcomeEmail({ email: user.email, name: user.name });
    return issueTokens(user, client);
  },

  /** The admin panel's sign-in: hospital staff only (active, non-patient accounts). */
  async adminLogin(input: LoginInput, client: ClientContext) {
    const credentials = await userService.findCredentialsByEmail(input.email);
    const valid = await verifyPassword(input.password, credentials?.passwordHash ?? (await dummyHash));

    // Said only after the right password: anything else would tell which emails have an account.
    if (!credentials || !valid) throw AppError.unauthorized('Invalid email or password');
    if (credentials.role === 'patient') {
      throw AppError.forbidden(
        'This sign-in is for hospital staff. Patients sign in on the website with their mobile number.',
      );
    }
    if (!credentials.isActive) throw AppError.forbidden('This account has been disabled');

    return issueTokens(await userService.getById(credentials.id), client);
  },

  /**
   * Refresh token rotation:
   * 1. The JWT must be valid (signature, expiry, issuer, audience, type).
   * 2. Its session is consumed atomically; a new refresh token replaces it.
   * 3. The token just exchanged still works for a few seconds: a reload can cut off the answer
   *    that carried the new cookie (REFRESH_GRACE_MS).
   * 4. A valid JWT whose session is gone was used before that: either an attacker or the real
   *    user holds a stolen copy. Revoke every session of that user. (Unless the token is from
   *    before all sessions were ended on purpose: a password change, "sign out everywhere"...)
   * With a `panel`, the session must belong there (checked first, so a refused one isn't used up).
   */
  async refresh(refreshToken: string | undefined, client: ClientContext, panel?: Panel) {
    if (!refreshToken) throw AppError.unauthorized('Missing refresh token');

    const claims = verifyRefreshToken(refreshToken);
    if (!claims) throw sessionExpired();

    if (panel) {
      const owner = await userService.getById(claims.userId).catch(() => null);
      if (!owner || (owner.role === 'patient' ? 'patient' : 'admin') !== panel) throw sessionExpired();
    }

    const session = await sessionRepository.consume(claims.jti, claims.userId);
    if (!session) {
      // Ended on purpose (e.g. the user's other device, signed out from here): just refuse it.
      const endedAt = await userService.sessionsEndedAt(claims.userId);
      if (endedAt && claims.issuedAt * 1000 <= endedAt.getTime()) throw sessionExpired();
      await endAllSessions(claims.userId);
      logger.warn(
        { userId: claims.userId, ip: client.ip },
        'Refresh token reuse detected; all sessions revoked',
      );
      throw sessionExpired();
    }

    const user = await userService.getById(claims.userId).catch(() => null);
    if (!user?.isActive) throw sessionExpired();

    return issueTokens(user, client, session.family);
  },

  async logout(refreshToken: string | undefined) {
    const claims = refreshToken ? verifyRefreshToken(refreshToken) : null;
    if (claims) await sessionRepository.endSession(claims.jti);
  },

  /**
   * Changes the password after checking the current one, then signs out every device
   * (anyone who knew the old password) and starts a fresh session for this one.
   */
  async changePassword(userId: string, input: ChangePasswordInput, client: ClientContext) {
    const credentials = await userService.findCredentialsById(userId);
    if (!credentials?.isActive) throw sessionExpired();
    if (!credentials.passwordHash) {
      throw AppError.badRequest(
        'Patients sign in with a code sent to their mobile, so there is no password to change',
      );
    }
    if (!(await verifyPassword(input.currentPassword, credentials.passwordHash))) {
      throw AppError.badRequest('Your current password is not correct', [
        { path: 'currentPassword', message: 'Your current password is not correct' },
      ]);
    }
    await userService.setPasswordHash(userId, await hashPassword(input.newPassword));
    await endAllSessions(userId);
    return issueTokens(await userService.getById(userId), client);
  },

  /**
   * Emails a one-time reset link if an active staff account has this email. The response is the same
   * either way, and the email is sent in the background, so the endpoint never reveals whether
   * an account exists. Only a hash of the token is stored; a new request replaces the old link.
   */
  async forgotPassword({ email }: ForgotPasswordInput) {
    const user = await userService.findByEmail(email);
    // Staff only: patients have no password (they sign in with a code by SMS).
    if (!user?.isActive || user.role === 'patient' || !user.email) return;
    const to = user.email;

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);
    await userService.setPasswordResetToken(user.id, hashResetToken(token), expiresAt);

    const link = `${env.APP_URL.replace(/\/$/, '')}/reset-password?${new URLSearchParams({ token })}`;
    settingsService
      .hospitalName()
      .then((hospital) => sendMail({ to, ...resetEmail(user.name, link, hospital) }))
      .catch((err: unknown) => logger.error({ err, userId: user.id }, 'Failed to send password reset email'));
  },

  /** Sets a new password from a reset link, then signs the account out on every device. */
  async resetPassword({ token, newPassword }: ResetPasswordInput) {
    const user = await userService.resetPasswordByToken(
      hashResetToken(token),
      await hashPassword(newPassword),
    );
    if (!user) {
      throw AppError.badRequest('This reset link is invalid or has expired. Please request a new one.');
    }
    await endAllSessions(user.id);
  },

  /** Signs the user out on every device. */
  async logoutAll(userId: string) {
    await endAllSessions(userId);
  },
};
