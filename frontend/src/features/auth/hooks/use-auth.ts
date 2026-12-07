import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { refreshSession } from '@/lib/api-client';
import { listenForSessionChanges, shareSession, shareSignOut } from '@/lib/session-sync';
import { useAuthStore } from '@/stores/auth-store';
import type { User } from '@/types/api';

import { authApi } from '../api/auth.api';

/** Signs this tab in and tells the other open tabs (they switch to the same account). */
function useStartSession() {
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);
  return (session: { accessToken: string; user: User }) => {
    const previous = useAuthStore.getState().user;
    // A different account in this tab: nothing cached for the previous one may show.
    if (previous && previous.id !== session.user.id) queryClient.clear();
    setSession(session);
    shareSession(session);
  };
}

export function useLogin() {
  return useMutation({ mutationFn: authApi.login, onSuccess: useStartSession() });
}

export function useRegister() {
  return useMutation({ mutationFn: authApi.register, onSuccess: useStartSession() });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  return useMutation({
    mutationFn: authApi.logout,
    // Log out locally even if the request fails.
    onSettled: () => {
      clearSession();
      queryClient.clear();
      shareSignOut();
    },
  });
}

/** Signs out on every device (this one included). */
export function useLogoutAll() {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  return useMutation({
    mutationFn: authApi.logoutAll,
    onSuccess: () => {
      clearSession();
      queryClient.clear();
      shareSignOut();
    },
  });
}

/** Changing the password signs out other devices; this one gets a fresh session. */
export function useChangePassword() {
  return useMutation({ mutationFn: authApi.changePassword, onSuccess: useStartSession() });
}

export function useUpdateProfile() {
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({ mutationFn: authApi.updateProfile, onSuccess: setUser });
}

/** Upload, replace (file) or remove (null) your own profile photo. */
export function useSetMyPhoto() {
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({ mutationFn: authApi.setPhoto, onSuccess: setUser });
}

/** Emails a reset link (the server answers the same whether or not the account exists). */
export function useForgotPassword() {
  return useMutation({ mutationFn: authApi.forgotPassword });
}

export function useResetPassword() {
  return useMutation({ mutationFn: authApi.resetPassword });
}

/** On app start, trade the refresh cookie (if any) for an access token. */
export function useRestoreSession() {
  useEffect(() => {
    const stopListening = listenForSessionChanges();
    void refreshSession();
    return stopListening;
  }, []);
}

export const useAuth = () => {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  return { status, user, isAuthenticated: status === 'authenticated' };
};
