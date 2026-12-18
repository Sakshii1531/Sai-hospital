import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { refreshSession } from '@/lib/api-client';
import { clearBookingDraft } from '@/lib/booking-draft';
import { stopPush } from '@/lib/push';
import { listenForSessionChanges, shareSession, shareSignOut } from '@/lib/session-sync';
import { useAuthStore, type Session } from '@/stores/auth-store';
import type { Permission } from '@/types/api';

import { authApi } from '../api/auth.api';

/** Signs this tab in and tells the other open tabs (they switch to the same account). */
function useStartSession() {
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);
  return (session: Session) => {
    const previous = useAuthStore.getState().user;
    // A different account in this tab: nothing cached for the previous one may show.
    if (previous && previous.id !== session.user.id) queryClient.clear();
    setSession(session);
    shareSession(session);
  };
}

/** Patients: text a sign-in code. */
export function useRequestOtp() {
  return useMutation({ mutationFn: authApi.requestOtp });
}

/** Patients: check the code. A known number is signed in straight away. */
export function useVerifyOtp() {
  const startSession = useStartSession();
  return useMutation({
    mutationFn: authApi.verifyOtp,
    onSuccess: (result) => {
      if (result.status === 'signed_in') startSession(result);
    },
  });
}

/** Patients with a new number: finish signing up, then they're signed in. */
export function useCompleteSignup() {
  return useMutation({ mutationFn: authApi.completeSignup, onSuccess: useStartSession() });
}

/** The admin panel's sign-in: staff accounts only. */
export function useAdminLogin() {
  return useMutation({ mutationFn: authApi.adminLogin, onSuccess: useStartSession() });
}


export function useLogout() {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  return useMutation({
    mutationFn: async () => {
      // While still signed in: nothing of this account may pop up on the device afterwards.
      await stopPush();
      await authApi.logout();
    },
    // Log out locally even if the request fails.
    onSettled: () => {
      clearSession();
      queryClient.clear();
      clearBookingDraft();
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
      clearBookingDraft();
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

/**
 * The signed-in staff member's admin role and permissions. `can('payments.view')` mirrors the
 * server's check; use it to hide what the role may not use (the server refuses it anyway).
 */
export function usePermissions() {
  const access = useAuthStore((s) => s.access);
  const can = (...permissions: Permission[]) => permissions.every((p) => access.permissions.includes(p));
  const canAny = (...permissions: Permission[]) => permissions.some((p) => access.permissions.includes(p));
  return { role: access.role, permissions: access.permissions, can, canAny };
}
