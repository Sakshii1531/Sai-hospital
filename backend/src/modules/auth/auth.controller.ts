import type { CookieOptions, Request, Response } from 'express';

import { API_V1_PREFIX, PANEL_HEADER, REFRESH_TOKEN_COOKIES, type Panel } from '../../config/constants.js';
import { env, isProduction } from '../../config/env.js';
import { sendNoContent, sendSuccess } from '../../core/http/response.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { authService, type AuthResult, type ClientContext } from './auth.service.js';
import type {
  ChangePasswordInput,
  CompleteSignupInput,
  ForgotPasswordInput,
  LoginInput,
  RequestOtpInput,
  ResetPasswordInput,
  VerifyOtpInput,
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

const cookieFor = (role: string) => REFRESH_TOKEN_COOKIES[role === 'patient' ? 'patient' : 'admin'];

const setRefreshCookie = (res: Response, { user, refreshToken, refreshTokenExpiresAt }: AuthResult) =>
  res.cookie(cookieFor(user.role), refreshToken, { ...cookieOptions, expires: refreshTokenExpiresAt });

/** The panel the app is in; undefined for clients that don't say. */
function panelOf(req: Request): Panel | undefined {
  const panel = req.get(PANEL_HEADER);
  return panel === 'patient' || panel === 'admin' ? panel : undefined;
}

/** The cookies to look in, first match wins. */
function readRefreshCookie(req: Request, names: string[]) {
  const name = names.find((n) => req.cookies?.[n]);
  return name ? { name, token: req.cookies[name] as string } : undefined;
}

function sendAuthResult(res: Response, result: AuthResult, status = 200) {
  const { user, access, accessToken } = result;
  setRefreshCookie(res, result);
  sendSuccess(res, { user, access, accessToken }, { status });
}

export const authController = {
  async requestOtp(req: Request, res: Response) {
    sendSuccess(res, await authService.requestOtp(req.body as RequestOtpInput));
  },

  async verifyOtp(req: Request, res: Response) {
    const result = await authService.verifyOtp(req.body as VerifyOtpInput, clientContext(req));
    if (result.status === 'new_user') return sendSuccess(res, result);
    setRefreshCookie(res, result);
    sendSuccess(res, {
      status: result.status,
      user: result.user,
      access: result.access,
      accessToken: result.accessToken,
    });
  },

  async completeSignup(req: Request, res: Response) {
    sendAuthResult(
      res,
      await authService.completeSignup(req.body as CompleteSignupInput, clientContext(req)),
      201,
    );
  },

  async adminLogin(req: Request, res: Response) {
    sendAuthResult(res, await authService.adminLogin(req.body as LoginInput, clientContext(req)));
  },

  async refresh(req: Request, res: Response) {
    const panel = panelOf(req);
    // Staff who signed in before each panel had its own cookie still have theirs in the patient one:
    // the service accepts it only if it is a staff session, and it moves to the staff cookie.
    const names =
      panel === 'patient'
        ? [REFRESH_TOKEN_COOKIES.patient]
        : panel === 'admin'
          ? [REFRESH_TOKEN_COOKIES.admin, REFRESH_TOKEN_COOKIES.patient]
          : [REFRESH_TOKEN_COOKIES.patient, REFRESH_TOKEN_COOKIES.admin];
    const cookie = readRefreshCookie(req, names);
    const result = await authService.refresh(cookie?.token, clientContext(req), panel);
    // The token just used must not stay behind: using it again would look like a stolen one.
    if (cookie && cookie.name !== cookieFor(result.user.role)) res.clearCookie(cookie.name, cookieOptions);
    sendAuthResult(res, result);
  },

  async logout(req: Request, res: Response) {
    // Only this panel's session: the other one stays signed in.
    const panel = panelOf(req);
    const cookie = readRefreshCookie(
      req,
      panel ? [REFRESH_TOKEN_COOKIES[panel]] : [REFRESH_TOKEN_COOKIES.patient, REFRESH_TOKEN_COOKIES.admin],
    );
    await authService.logout(cookie?.token);
    res.clearCookie(cookie?.name ?? REFRESH_TOKEN_COOKIES[panel ?? 'patient'], cookieOptions);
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
    res.clearCookie(cookieFor(currentUser(req).role), cookieOptions);
    sendNoContent(res);
  },
};
