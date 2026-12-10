import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { http } from '@/lib/api-client';
import { shareSignOut } from '@/lib/session-sync';
import { useAuthStore } from '@/stores/auth-store';
import type { Schemas } from '@/types/api';

export const accountApi = {
  deletionCheck: () => http.get<Schemas['DeletionCheck']>('/account/deletion-check'),
  /** Texts the patient a code to confirm the deletion. */
  sendCode: () => http.post<Schemas['OtpSent']>('/account/delete/code'),
  delete: (body: Schemas['DeleteAccountRequest']) => http.post<void>('/account/delete', body),
};

/** Navigation state that tells the "account deleted" page to finish signing out. */
export interface AccountDeletedState {
  deleted: true;
}

/** What deleting the account would cancel, and anything that blocks it. Always fresh. */
export function useDeletionCheck(enabled: boolean) {
  return useQuery({
    queryKey: ['account', 'deletion-check'],
    queryFn: accountApi.deletionCheck,
    enabled,
    staleTime: 0,
  });
}

/**
 * Deletes the account (the server ends every session) and moves to the "account deleted" page,
 * which then signs out locally. Signing out here instead would make the account page, still on
 * screen during the navigation, redirect to the sign-in page.
 */
export function useSendDeletionCode() {
  return useMutation({ mutationFn: accountApi.sendCode });
}

export function useDeleteAccount() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: accountApi.delete,
    onSuccess: () =>
      navigate('/account-deleted', { replace: true, state: { deleted: true } satisfies AccountDeletedState }),
  });
}

/** On the "account deleted" page: clears the session here and in other tabs. */
export function useFinishAccountDeletion(deleted: boolean) {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  useEffect(() => {
    if (!deleted) return;
    clearSession();
    queryClient.clear();
    shareSignOut();
  }, [deleted, clearSession, queryClient]);
}
