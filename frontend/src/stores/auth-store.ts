import { create } from 'zustand';

import type { User } from '@/types/api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  /** Kept in memory only. The refresh token is an httpOnly cookie the JS never sees. */
  accessToken: string | null;
  user: User | null;
  setSession: (session: { accessToken: string; user: User }) => void;
  /** After the user edits their own profile. */
  setUser: (user: User) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  status: 'loading',
  accessToken: null,
  user: null,
  setSession: ({ accessToken, user }) => set({ status: 'authenticated', accessToken, user }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ status: 'unauthenticated', accessToken: null, user: null }),
}));
