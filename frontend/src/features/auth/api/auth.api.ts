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
};
