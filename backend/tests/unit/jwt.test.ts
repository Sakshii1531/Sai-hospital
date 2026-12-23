import { describe, expect, it } from 'vitest';

import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/core/auth/jwt.js';

describe('access tokens', () => {
  it('round-trips the principal', () => {
    const token = signAccessToken({ id: 'user-1', role: 'admin', permissions: ['payments.view'] });
    expect(verifyAccessToken(token)).toEqual({ id: 'user-1', role: 'admin', permissions: ['payments.view'] });
  });

  it('rejects tampered or malformed tokens', () => {
    const token = signAccessToken({ id: 'user-1', role: 'patient', permissions: [] });
    expect(verifyAccessToken(`${token}x`)).toBeNull();
    expect(verifyAccessToken('not-a-jwt')).toBeNull();
  });
});

describe('refresh tokens', () => {
  it('carries the user id and a unique jti', () => {
    const a = signRefreshToken('user-1');
    const b = signRefreshToken('user-1');
    expect(verifyRefreshToken(a.token)).toEqual({
      userId: 'user-1',
      jti: a.jti,
      issuedAt: expect.closeTo(Date.now() / 1000, -1),
    });
    expect(a.jti).not.toBe(b.jti);
    expect(a.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('cannot be used in place of the other token type', () => {
    const refresh = signRefreshToken('user-1').token;
    const access = signAccessToken({ id: 'user-1', role: 'admin', permissions: [] });
    expect(verifyAccessToken(refresh)).toBeNull();
    expect(verifyRefreshToken(access)).toBeNull();
  });
});
