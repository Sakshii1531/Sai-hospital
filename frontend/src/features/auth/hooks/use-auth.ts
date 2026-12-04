import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { refreshSession } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

import { authApi } from '../api/auth.api';

export function useLogin() {
  const setSession = useAuthStore((s) => s.setSession);
  return useMutation({ mutationFn: authApi.login, onSuccess: setSession });
}

export function useRegister() {
  const setSession = useAuthStore((s) => s.setSession);
  return useMutation({ mutationFn: authApi.register, onSuccess: setSession });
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
    },
  });
}

/** On app start, trade the refresh cookie (if any) for an access token. */
export function useRestoreSession() {
  useEffect(() => {
    void refreshSession();
  }, []);
}

export const useAuth = () => {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  return { status, user, isAuthenticated: status === 'authenticated' };
};
