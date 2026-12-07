import { http } from '@/lib/api-client';
import type { Schemas, User } from '@/types/api';

type AuthResult = Schemas['AuthResult'];

export const authApi = {
  login: (input: Schemas['LoginRequest']) => http.post<AuthResult>('/auth/login', input),
  register: (input: Schemas['RegisterRequest']) => http.post<AuthResult>('/auth/register', input),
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
