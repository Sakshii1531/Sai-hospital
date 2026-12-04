import { randomUUID } from 'node:crypto';

import jwt, { type SignOptions } from 'jsonwebtoken';

import { env } from '../../config/env.js';
import { ROLES, type Role } from './roles.js';

/** The authenticated principal attached to `req.user`. */
export interface AuthUser {
  id: string;
  role: Role;
}

/** What a valid refresh token identifies: the user and the session (`jti`) it belongs to. */
export interface RefreshTokenClaims {
  userId: string;
  jti: string;
  /** When the token was issued (seconds since the epoch). */
  issuedAt: number;
}

type TokenType = 'access' | 'refresh';

const DAY_SECONDS = 24 * 60 * 60;

const baseOptions = () => ({
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
  algorithm: 'HS256' as const,
});

function verify(token: string, secret: string, type: TokenType): jwt.JwtPayload | null {
  try {
    const decoded = jwt.verify(token, secret, { ...baseOptions(), algorithms: ['HS256'] });
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string' || decoded.typ !== type) return null;
    return decoded;
  } catch {
    return null; // bad signature, expired, wrong issuer/audience, malformed
  }
}

// --- Access tokens: short-lived, sent as `Authorization: Bearer` -----------------

export function signAccessToken(user: AuthUser): string {
  return jwt.sign({ role: user.role, typ: 'access' }, env.JWT_ACCESS_SECRET, {
    ...baseOptions(),
    subject: user.id,
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
  });
}

/** Returns the principal, or `null` if the token is invalid or expired. */
export function verifyAccessToken(token: string): AuthUser | null {
  const payload = verify(token, env.JWT_ACCESS_SECRET, 'access');
  const role = payload?.role as Role | undefined;
  if (!payload || !role || !ROLES.includes(role)) return null;
  return { id: payload.sub!, role };
}

// --- Refresh tokens: long-lived, httpOnly cookie, one per session, rotated on use --

export function signRefreshToken(userId: string): { token: string; jti: string; expiresAt: Date } {
  const jti = randomUUID();
  const expiresInSeconds = env.JWT_REFRESH_TTL_DAYS * DAY_SECONDS;
  const token = jwt.sign({ typ: 'refresh' }, env.JWT_REFRESH_SECRET, {
    ...baseOptions(),
    subject: userId,
    jwtid: jti,
    expiresIn: expiresInSeconds,
  });
  return { token, jti, expiresAt: new Date(Date.now() + expiresInSeconds * 1000) };
}

export function verifyRefreshToken(token: string): RefreshTokenClaims | null {
  const payload = verify(token, env.JWT_REFRESH_SECRET, 'refresh');
  if (!payload || typeof payload.jti !== 'string') return null;
  return { userId: payload.sub!, jti: payload.jti, issuedAt: payload.iat ?? 0 };
}
