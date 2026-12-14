import { create } from 'zustand';

import type { Access, User } from '@/types/api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface Session {
  accessToken: string;
  user: User;
  access?: Access;
}

export const NO_ACCESS: Access = { role: null, permissions: [] };

interface AuthState {
  status: AuthStatus;
  /** Still `loading` because the server can't be reached; it is being tried again. */
  unreachable: boolean;
  /** Kept in memory only. The refresh token is an httpOnly cookie the JS never sees. */
  accessToken: string | null;
  user: User | null;
  /** Admin panel: the role and permissions this session's token carries. */
  access: Access;
  setSession: (session: Session) => void;
  /** After the user edits their own profile. */
  setUser: (user: User) => void;
  clearSession: () => void;
  /** Moving between the website and the admin panel: that panel's session is being looked up. */
  startLoading: () => void;
  setUnreachable: (unreachable: boolean) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  status: 'loading',
  unreachable: false,
  accessToken: null,
  user: null,
  access: NO_ACCESS,
  setSession: ({ accessToken, user, access }) =>
    set({ status: 'authenticated', unreachable: false, accessToken, user, access: access ?? NO_ACCESS }),
  setUser: (user) => set({ user }),
  startLoading: () =>
    set({ status: 'loading', unreachable: false, accessToken: null, user: null, access: NO_ACCESS }),
  setUnreachable: (unreachable) => set({ unreachable }),
  clearSession: () =>
    set({ status: 'unauthenticated', unreachable: false, accessToken: null, user: null, access: NO_ACCESS }),
}));
