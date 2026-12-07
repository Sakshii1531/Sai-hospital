import type { CookieOptions, Request, Response } from 'express';

import { API_V1_PREFIX, REFRESH_TOKEN_COOKIE } from '../../config/constants.js';
import { env, isProduction } from '../../config/env.js';
import { sendNoContent, sendSuccess } from '../../core/http/response.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { authService, type AuthResult, type ClientContext } from './auth.service.js';
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from './auth.validators.js';

// The refresh token lives in an httpOnly cookie scoped to the auth routes:
// JavaScript can't read it and it isn't sent with any other request.
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction || env.COOKIE_SAME_SITE === 'none',
  sameSite: env.COOKIE_SAME_SITE,
  path: `${API_V1_PREFIX}/auth`,
};

const clientContext = (req: Request): ClientContext => ({
  userAgent: req.get('user-agent'),
  ip: req.ip,
});

const readRefreshToken = (req: Request): string | undefined => req.cookies?.[REFRESH_TOKEN_COOKIE];

function sendAuthResult(
  res: Response,
  { user, accessToken, refreshToken, refreshTokenExpiresAt }: AuthResult,
  status = 200,
) {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, { ...cookieOptions, expires: refreshTokenExpiresAt });
  sendSuccess(res, { user, accessToken }, { status });
}

export const authController = {
  async register(req: Request, res: Response) {
    sendAuthResult(res, await authService.register(req.body as RegisterInput, clientContext(req)), 201);
  },

  async login(req: Request, res: Response) {
    sendAuthResult(res, await authService.login(req.body as LoginInput, clientContext(req)));
  },

  async refresh(req: Request, res: Response) {
    sendAuthResult(res, await authService.refresh(readRefreshToken(req), clientContext(req)));
  },

  async logout(req: Request, res: Response) {
    await authService.logout(readRefreshToken(req));
    res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions);
    sendNoContent(res);
  },

  async changePassword(req: Request, res: Response) {
    sendAuthResult(
      res,
      await authService.changePassword(
        currentUser(req).id,
        req.body as ChangePasswordInput,
        clientContext(req),
      ),
    );
  },

  async forgotPassword(req: Request, res: Response) {
    await authService.forgotPassword(req.body as ForgotPasswordInput);
    sendNoContent(res);
  },

  async resetPassword(req: Request, res: Response) {
    await authService.resetPassword(req.body as ResetPasswordInput);
    sendNoContent(res);
  },

  async logoutAll(req: Request, res: Response) {
    await authService.logoutAll(currentUser(req).id);
    res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions);
    sendNoContent(res);
  },
};
