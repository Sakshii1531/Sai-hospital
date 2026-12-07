import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  AuthResultSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from './auth.validators.js';

export function registerAuthDocs() {
  const AuthResult = registry.register('AuthResult', AuthResultSchema);
  const RegisterRequest = registry.register('RegisterRequest', registerSchema);
  const LoginRequest = registry.register('LoginRequest', loginSchema);
  const cookieNote = 'Also sets the httpOnly `refresh_token` cookie.';

  registry.registerPath({
    method: 'post',
    path: '/auth/register',
    tags: ['Auth'],
    summary: 'Create an account',
    description: cookieNote,
    request: { body: { content: { 'application/json': { schema: RegisterRequest } } } },
    responses: {
      201: successResponse(AuthResult, 'Account created'),
      409: errorResponses[409],
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/login',
    tags: ['Auth'],
    summary: 'Log in with email and password',
    description: cookieNote,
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
    description: `Rotates the refresh token: the one sent is invalidated. Re-using an old refresh token revokes all of the user's sessions. ${cookieNote}`,
    responses: { 200: successResponse(AuthResult), 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'post',
    path: '/auth/logout',
    tags: ['Auth'],
    summary: 'End the current session',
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
    summary: 'Change your password; signs out every other device',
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
    summary: 'Email a password reset link',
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
