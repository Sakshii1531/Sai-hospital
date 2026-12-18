import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import type { MemberVerification, Membership, MembershipDetails, QueryOf, Schemas } from '@/types/api';

/** Days before a membership ends that its member is asked to renew (as the server's reminder). */
export const RENEWAL_REMINDER_DAYS = 7;

/** Patients' memberships (purchases). Plans themselves live in api.ts. */
export const membershipKeys = {
  all: ['memberships'] as const,
  mine: ['memberships', 'mine'] as const,
  list: (params: QueryOf<'/memberships'>) => ['memberships', 'list', params] as const,
  details: (id: string) => ['memberships', 'details', id] as const,
};

export function useMyMemberships(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: membershipKeys.mine,
    queryFn: () => http.get<Membership[]>('/memberships/mine'),
    ...options,
  });
}

/** The membership whose benefits apply now, if any. */
export function useActiveMembership(options: { enabled?: boolean } = {}) {
  const query = useMyMemberships(options);
  return query.data?.find((m) => m.status === 'active');
}

/** Whether a membership number typed while booking can be used for it, and if not, why. */
export function useMembershipCheck(body: Schemas['CheckMembershipRequest'], enabled: boolean) {
  return useQuery({
    queryKey: ['memberships', 'check', body],
    queryFn: () => http.post<Schemas['MembershipCheck']>('/memberships/check', body),
    enabled,
    retry: false,
  });
}

export function useMemberships(params: QueryOf<'/memberships'>, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: membershipKeys.list(params),
    queryFn: () => http.getPage<Membership>('/memberships', { params }),
    placeholderData: keepPreviousData,
    ...options,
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

/** Anyone: is this member ID valid? (status, plan and dates only: the card's QR link). */
export function useVerifyMember(memberNo: string) {
  return useQuery({
    queryKey: ['memberships', 'verify', memberNo] as const,
    queryFn: () => http.get<MemberVerification>(`/memberships/verify/${encodeURIComponent(memberNo)}`),
    // An unknown ID stays unknown: only a failed connection is worth trying again.
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

/** Staff: one membership with the benefits it has given, and what can be refunded. */
export function useMembershipDetails(id: string | undefined) {
  return useQuery({
    queryKey: membershipKeys.details(id ?? ''),
    queryFn: () => http.get<MembershipDetails>(`/memberships/${id}`),
    enabled: Boolean(id),
  });
}

/** Staff: cancel a membership, refunding the amount chosen. */
export function useCancelMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Schemas['CancelMembershipRequest']) =>
      http.post<Membership>(`/memberships/${id}/cancel`, body),
    // Payments change too (the refund).
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
