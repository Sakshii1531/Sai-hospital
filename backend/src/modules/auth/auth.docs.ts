import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  AuthResultSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  completeSignupSchema,
  loginSchema,
  OtpSentSchema,
  requestOtpSchema,
  resetPasswordSchema,
  verifyOtpSchema,
  VerifyOtpResultSchema,
} from './auth.validators.js';

export function registerAuthDocs() {
  const AuthResult = registry.register('AuthResult', AuthResultSchema);
  const LoginRequest = registry.register('LoginRequest', loginSchema);
  const cookieNote =
    'Also sets the httpOnly refresh cookie: `refresh_token` for patients, `refresh_token_admin` for staff.';

  registry.registerPath({
    method: 'post',
    path: '/auth/otp/request',
    tags: ['Auth'],
    summary: 'Patients, step 1: text a 6-digit sign-in code to an Indian mobile',
    description:
      'Same answer whether or not the number has an account. One code per 30 seconds and 5 per hour per number; a code works for 5 minutes. Without an SMS gateway (development) the code is returned as `devCode`.',
    request: {
      body: {
        content: { 'application/json': { schema: registry.register('RequestOtpRequest', requestOtpSchema) } },
      },
    },
    responses: {
      200: successResponse(registry.register('OtpSent', OtpSentSchema)),
      422: errorResponses[422],
      429: errorResponses[429],
      503: errorResponses[503],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/otp/verify',
    tags: ['Auth'],
    summary: 'Patients, step 2: check the code; signs in, or starts sign-up for a new number',
    description: `\`signed_in\`: ${cookieNote} \`new_user\`: finish with POST /auth/otp/complete-signup. Five wrong codes end that code.`,
    request: {
      body: {
        content: { 'application/json': { schema: registry.register('VerifyOtpRequest', verifyOtpSchema) } },
      },
    },
    responses: {
      200: successResponse(registry.register('VerifyOtpResult', VerifyOtpResultSchema)),
      400: errorResponses[400],
      403: errorResponses[403],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/otp/complete-signup',
    tags: ['Auth'],
    summary: 'Patients, step 3 (new number): name, optional email and accepting the terms',
    description: cookieNote,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('CompleteSignupRequest', completeSignupSchema) },
        },
      },
    },
    responses: {
      201: successResponse(AuthResult, 'Account created'),
      400: errorResponses[400],
      409: errorResponses[409],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/admin/login',
    tags: ['Auth'],
    summary: 'Admin panel sign-in: hospital staff only',
    description: `Like /auth/login, but patient accounts are refused (403). The result's \`access\` holds the staff member's role and permissions. ${cookieNote}`,
    request: { body: { content: { 'application/json': { schema: LoginRequest } } } },
    responses: {
      200: successResponse(AuthResult),
      401: errorResponses[401],
      403: errorResponses[403],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/refresh',
    tags: ['Auth'],
    summary: 'Exchange the refresh cookie for a new access token',
    description: `Rotates the refresh token: the one sent is invalidated. Re-using an old refresh token revokes all of the user's sessions. Send \`X-Panel: patient\` or \`X-Panel: admin\` to say which of the two sessions to refresh. ${cookieNote}`,
    responses: { 200: successResponse(AuthResult), 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout',
    tags: ['Auth'],
    summary: 'End the current session',
    description: 'With `X-Panel: patient` or `X-Panel: admin`, only the session of that panel ends.',
    responses: { 204: { description: 'Logged out' } },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout-all',
    tags: ['Auth'],
    summary: 'End every session of the current user (all devices)',
    security: [{ [bearerAuth.name]: [] }],
    responses: { 204: { description: 'All sessions ended' }, 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/change-password',
    tags: ['Auth'],
    summary: 'Staff: change your password; signs out every other device',
    description: `Starts a fresh session for this device. ${cookieNote}`,
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ChangePasswordRequest', changePasswordSchema) },
        },
      },
    },
    responses: {
      200: successResponse(AuthResult),
      400: errorResponses[400],
      401: errorResponses[401],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/forgot-password',
    tags: ['Auth'],
    summary: 'Staff: email a password reset link (patients have no password)',
    description:
      'Always answers 204, whether or not an account has this email, so the endpoint cannot be used to find accounts.',
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ForgotPasswordRequest', forgotPasswordSchema) },
        },
      },
    },
    responses: { 204: { description: 'Accepted' }, 422: errorResponses[422], 429: errorResponses[429] },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/reset-password',
    tags: ['Auth'],
    summary: 'Set a new password with the token from the reset email; signs out every device',
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ResetPasswordRequest', resetPasswordSchema) },
        },
      },
    },
    responses: {
      204: { description: 'Password changed' },
      400: errorResponses[400],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });
}
