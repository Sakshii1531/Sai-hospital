import { http } from '@/lib/api-client';
import type { Schemas, User } from '@/types/api';

type AuthResult = Schemas['AuthResult'];

export const authApi = {
  /** Patients, step 1: text a sign-in code to this mobile. */
  requestOtp: (input: Schemas['RequestOtpRequest']) =>
    http.post<Schemas['OtpSent']>('/auth/otp/request', input),
  /** Patients, step 2: the code. Signs in, or (new number) returns a token to finish signing up. */
  verifyOtp: (input: Schemas['VerifyOtpRequest']) =>
    http.post<Schemas['VerifyOtpResult']>('/auth/otp/verify', input),
  /** Patients, step 3 for a new number: name, optional email, terms. */
  completeSignup: (input: Schemas['CompleteSignupRequest']) =>
    http.post<AuthResult>('/auth/otp/complete-signup', input),
  /** Staff: the admin panel's email + password sign-in. */
  adminLogin: (input: Schemas['LoginRequest']) => http.post<AuthResult>('/auth/admin/login', input),
  logout: () => http.post<void>('/auth/logout'),
  logoutAll: () => http.post<void>('/auth/logout-all'),
  changePassword: (input: Schemas['ChangePasswordRequest']) =>
    http.post<AuthResult>('/auth/change-password', input),
  updateProfile: (input: Schemas['UpdateProfileRequest']) => http.patch<User>('/users/me', input),
  forgotPassword: (input: Schemas['ForgotPasswordRequest']) =>
    http.post<void>('/auth/forgot-password', input),
  resetPassword: (input: Schemas['ResetPasswordRequest']) => http.post<void>('/auth/reset-password', input),
  /** Upload or replace (file) or remove (null) the signed-in user's photo. */
  setPhoto: (file: File | null) => {
    if (!file) return http.delete<User>('/users/me/photo');
    const form = new FormData();
    form.append('photo', file);
    return http.put<User>('/users/me/photo', form);
  },
};
