import { Router } from 'express';

import { authenticate } from '../../core/middleware/authenticate.js';
import { authRateLimiter } from '../../core/middleware/security.js';
import { validate } from '../../core/middleware/validate.js';
import { authController } from './auth.controller.js';
import {
  changePasswordSchema,
  completeSignupSchema,
  forgotPasswordSchema,
  loginSchema,
  requestOtpSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from './auth.validators.js';

export const authRouter = Router();

// Patients: mobile number + one-time code (sign-up happens the first time a number is used).
authRouter.post(
  '/otp/request',
  authRateLimiter,
  validate({ body: requestOtpSchema }),
  authController.requestOtp,
);
authRouter.post(
  '/otp/verify',
  authRateLimiter,
  validate({ body: verifyOtpSchema }),
  authController.verifyOtp,
);
authRouter.post(
  '/otp/complete-signup',
  authRateLimiter,
  validate({ body: completeSignupSchema }),
  authController.completeSignup,
);
// Hospital staff: email + password, for the admin panel.
authRouter.post('/admin/login', authRateLimiter, validate({ body: loginSchema }), authController.adminLogin);
authRouter.post('/refresh', authController.refresh);
authRouter.post('/logout', authController.logout);
authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validate({ body: forgotPasswordSchema }),
  authController.forgotPassword,
);
authRouter.post(
  '/reset-password',
  authRateLimiter,
  validate({ body: resetPasswordSchema }),
  authController.resetPassword,
);
authRouter.post('/logout-all', authenticate, authController.logoutAll);
authRouter.post(
  '/change-password',
  authRateLimiter,
  authenticate,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);
