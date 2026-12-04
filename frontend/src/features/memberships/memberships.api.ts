import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { Membership, QueryOf, Schemas } from '@/types/api';

/** Patients' memberships (purchases). Plans themselves live in api.ts. */
export const membershipKeys = {
  all: ['memberships'] as const,
  mine: ['memberships', 'mine'] as const,
  list: (params: QueryOf<'/memberships'>) => ['memberships', 'list', params] as const,
};

export function useMyMemberships(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: membershipKeys.mine,
    queryFn: () => http.get<Membership[]>('/memberships/mine'),
    ...options,
  });
}

/** The membership whose benefits apply now, if any. */
export function useActiveMembership() {
  const query = useMyMemberships();
  return query.data?.find((m) => m.status === 'active');
}

export function useMemberships(params: QueryOf<'/memberships'>) {
  return useQuery({
    queryKey: membershipKeys.list(params),
    queryFn: () => http.getPage<Membership>('/memberships', { params }),
    placeholderData: keepPreviousData,
  });
}

export function usePurchaseMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['PurchaseMembershipRequest']) =>
      http.post<Membership>('/memberships/purchase', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membershipKeys.all }),
  });
}

export function useSellMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['SellMembershipRequest']) => http.post<Membership>('/memberships', body),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** Front desk: mark one free health check-up as used. */
export function useRedeemCheckup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (membershipId: string) => http.post<Membership>(`/memberships/${membershipId}/checkups`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: membershipKeys.all }),
  });
}
