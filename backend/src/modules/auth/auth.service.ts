import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { notificationService } from '../notifications/index.js';
import { userService, type UserDto } from '../users/index.js';
import type { ChangePasswordInput, LoginInput, RegisterInput } from './auth.validators.js';
import { hashPassword, verifyPassword } from './password.js';
import { sessionRepository } from './session.repository.js';

export interface ClientContext {
  userAgent?: string;
  ip?: string;
}

export interface AuthResult {
  user: UserDto;
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = '$2b$10$XcpVih/GLqHmO3XHodVDMeZgp8odKdjiguyRVcRCUiLTKfu3RsFPK';

const sessionExpired = () => AppError.unauthorized('Session expired, please log in again');

/** Starts a new session: a fresh access token plus a refresh token tied to a stored `jti`. */
async function issueTokens(user: UserDto, client: ClientContext): Promise<AuthResult> {
  const refresh = signRefreshToken(user.id);
  await sessionRepository.create({
    userId: user.id,
    jti: refresh.jti,
    expiresAt: refresh.expiresAt,
    ...client,
  });
  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
  };
}

export const authService = {
  async register(input: RegisterInput, client: ClientContext) {
    const user = await userService.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
    notificationService.sendWelcomeEmail(user);
    return issueTokens(user, client);
  },

  async login({ email, password }: LoginInput, client: ClientContext) {
    const credentials = await userService.findCredentialsByEmail(email);
    const valid = await verifyPassword(password, credentials?.passwordHash ?? DUMMY_HASH);

    if (!credentials || !valid) throw AppError.unauthorized('Invalid email or password');
    if (!credentials.isActive) throw AppError.forbidden('This account has been disabled');

    return issueTokens(await userService.getById(credentials.id), client);
  },

  /**
   * Refresh token rotation:
   * 1. The JWT must be valid (signature, expiry, issuer, audience, type).
   * 2. Its session is consumed atomically; a new refresh token replaces it.
   * 3. A valid JWT whose session is already gone was used before: either an attacker or
   *    the real user holds a stolen copy. Revoke every session of that user. (Unless the
   *    token predates a password change, which revoked it deliberately.)
   */
  async refresh(refreshToken: string | undefined, client: ClientContext) {
    if (!refreshToken) throw AppError.unauthorized('Missing refresh token');

    const claims = verifyRefreshToken(refreshToken);
    if (!claims) throw sessionExpired();

    const session = await sessionRepository.consume(claims.jti, claims.userId);
    if (!session) {
      // Revoked on purpose by a password change (e.g. the user's other device): just refuse it.
      const changedAt = await userService.passwordChangedAt(claims.userId);
      if (changedAt && claims.issuedAt * 1000 <= changedAt.getTime()) throw sessionExpired();
      await sessionRepository.deleteAllForUser(claims.userId);
      logger.warn(
        { userId: claims.userId, ip: client.ip },
        'Refresh token reuse detected; all sessions revoked',
      );
      throw sessionExpired();
    }

    const user = await userService.getById(claims.userId).catch(() => null);
    if (!user?.isActive) throw sessionExpired();

    return issueTokens(user, client);
  },

  async logout(refreshToken: string | undefined) {
    const claims = refreshToken ? verifyRefreshToken(refreshToken) : null;
    if (claims) await sessionRepository.deleteByJti(claims.jti);
  },

  /**
   * Changes the password after checking the current one, then signs out every device
   * (anyone who knew the old password) and starts a fresh session for this one.
   */
  async changePassword(userId: string, input: ChangePasswordInput, client: ClientContext) {
    const credentials = await userService.findCredentialsById(userId);
    if (!credentials?.isActive) throw sessionExpired();
    if (!(await verifyPassword(input.currentPassword, credentials.passwordHash))) {
      throw AppError.badRequest('Your current password is not correct', [
        { path: 'currentPassword', message: 'Your current password is not correct' },
      ]);
    }
    await userService.setPasswordHash(userId, await hashPassword(input.newPassword));
    await sessionRepository.deleteAllForUser(userId);
    return issueTokens(await userService.getById(userId), client);
  },

  /** Signs the user out on every device. */
  async logoutAll(userId: string) {
    await sessionRepository.deleteAllForUser(userId);
  },
};
