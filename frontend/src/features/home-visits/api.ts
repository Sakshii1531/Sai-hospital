import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type HomeVisit = Schemas['HomeVisit'];
export type HomeVisitStatus = HomeVisit['status'];
export type HomeVisitConfig = Schemas['HomeVisitConfig'];
export type HomeVisitSettings = Schemas['HomeVisitSettings'];
export type HomeVisitSettingsInput = Schemas['UpdateHomeVisitSettingsRequest'];
export type HomeServiceability = Schemas['HomeVisitServiceability'];
export type HomeAvailability = Schemas['HomeAvailability'];
export type HomeQuote = Schemas['HomeQuote'];
export type BookHomeVisitInput = Schemas['BookHomeVisitRequest'];
export type FeeReason = NonNullable<NonNullable<HomeVisit['terms']>['cancelFeeReason']>;

type ServiceabilityParams = QueryOf<'/home-visits/serviceability'>;
type AvailabilityParams = QueryOf<'/home-visits/availability'>;
type QuoteParams = QueryOf<'/home-visits/quote'>;
type MineParams = QueryOf<'/home-visits/mine'>;
type ListParams = QueryOf<'/home-visits'>;

const BASE = '/home-visits';

export const homeVisitKeys = {
  all: ['home-visits'] as const,
  config: ['home-visits', 'config'] as const,
  settings: ['home-visits', 'settings'] as const,
  serviceability: (p: ServiceabilityParams) => ['home-visits', 'serviceability', p] as const,
  availability: (p: AvailabilityParams) => ['home-visits', 'availability', p] as const,
  quote: (p: QuoteParams) => ['home-visits', 'quote', p] as const,
  mine: (p: MineParams) => ['home-visits', 'mine', p] as const,
  list: (p: ListParams) => ['home-visits', 'list', p] as const,
  one: (id: string) => ['home-visits', 'one', id] as const,
};

export const homeVisitsApi = {
  config: () => http.get<HomeVisitConfig>(`${BASE}/config`),
  settings: () => http.get<HomeVisitSettings>(`${BASE}/settings`),
  updateSettings: (body: HomeVisitSettingsInput) => http.patch<HomeVisitSettings>(`${BASE}/settings`, body),
  serviceability: (params: ServiceabilityParams) =>
    http.get<HomeServiceability>(`${BASE}/serviceability`, { params }),
  availability: (params: AvailabilityParams) =>
    http.get<HomeAvailability>(`${BASE}/availability`, { params }),
  quote: (params: QuoteParams) => http.get<HomeQuote>(`${BASE}/quote`, { params }),
  book: (body: BookHomeVisitInput) => http.post<HomeVisit>(BASE, body),
  mine: (params: MineParams) => http.getPage<HomeVisit>(`${BASE}/mine`, { params }),
  list: (params: ListParams) => http.getPage<HomeVisit>(BASE, { params }),
  get: (id: string) => http.get<HomeVisit>(`${BASE}/${id}`),
  cancel: ({ id, reason }: { id: string; reason?: string }) =>
    http.post<HomeVisit>(`${BASE}/${id}/cancel`, { reason }),
  reschedule: ({ id, ...body }: { id: string } & Schemas['RescheduleHomeVisitRequest']) =>
    http.post<HomeVisit>(`${BASE}/${id}/reschedule`, body),
  confirm: ({ id, routeNote }: { id: string; routeNote?: string }) =>
    http.post<HomeVisit>(`${BASE}/${id}/confirm`, { ...(routeNote && { routeNote }) }),
  onTheWay: ({ id }: { id: string }) => http.post<HomeVisit>(`${BASE}/${id}/on-the-way`),
  reached: ({ id, ...body }: { id: string } & Schemas['HomeVisitReachedRequest']) =>
    http.post<HomeVisit>(`${BASE}/${id}/reached`, body),
  complete: ({ id }: { id: string }) => http.post<HomeVisit>(`${BASE}/${id}/complete`),
  missed: ({ id, ...body }: { id: string } & Schemas['HomeVisitMissedRequest']) =>
    http.post<HomeVisit>(`${BASE}/${id}/missed`, body),
  linkCollection: ({ id, bookingId }: { id: string; bookingId: string }) =>
    http.put<HomeVisit>(`${BASE}/${id}/home-collection`, { bookingId }),
  unlinkCollection: ({ id }: { id: string }) => http.delete<HomeVisit>(`${BASE}/${id}/home-collection`),
};

export function useHomeVisitConfig({ enabled = true } = {}) {
  return useQuery({
    queryKey: homeVisitKeys.config,
    queryFn: homeVisitsApi.config,
    staleTime: 60_000,
    enabled,
  });
}

export function useHomeVisitSettings() {
  return useQuery({ queryKey: homeVisitKeys.settings, queryFn: homeVisitsApi.settings });
}

export function useHomeServiceability(params: ServiceabilityParams | undefined) {
  return useQuery({
    queryKey: homeVisitKeys.serviceability(params!),
    queryFn: () => homeVisitsApi.serviceability(params!),
    enabled: Boolean(params),
  });
}

export function useHomeAvailability(params: AvailabilityParams | undefined) {
  return useQuery({
    queryKey: homeVisitKeys.availability(params!),
    queryFn: () => homeVisitsApi.availability(params!),
    enabled: Boolean(params),
    placeholderData: keepPreviousData,
  });
}

export function useHomeQuote(params: QuoteParams | undefined) {
  return useQuery({
    queryKey: homeVisitKeys.quote(params!),
    queryFn: () => homeVisitsApi.quote(params!),
    enabled: Boolean(params),
  });
}

export function useMyHomeVisits(params: MineParams) {
  return useQuery({
    queryKey: homeVisitKeys.mine(params),
    queryFn: () => homeVisitsApi.mine(params),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000, // the doctor's status moves while the patient waits
  });
}

export function useHomeVisits(params: ListParams) {
  return useQuery({
    queryKey: homeVisitKeys.list(params),
    queryFn: () => homeVisitsApi.list(params),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useHomeVisit(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: homeVisitKeys.one(id),
    queryFn: () => homeVisitsApi.get(id),
    enabled: Boolean(id) && enabled,
    refetchInterval: 30_000,
  });
}

/** A change to a home visit can change lists, times, payments and the appointment it holds. */
function useHomeVisitMutation<TVars, TData>(mutationFn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: homeVisitKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
      ]),
  });
}

export const useBookHomeVisit = () => useHomeVisitMutation(homeVisitsApi.book);
export const useCancelHomeVisit = () => useHomeVisitMutation(homeVisitsApi.cancel);
export const useRescheduleHomeVisit = () => useHomeVisitMutation(homeVisitsApi.reschedule);
export const useConfirmHomeVisit = () => useHomeVisitMutation(homeVisitsApi.confirm);
export const useHomeVisitOnTheWay = () => useHomeVisitMutation(homeVisitsApi.onTheWay);
export const useHomeVisitReached = () => useHomeVisitMutation(homeVisitsApi.reached);
export const useCompleteHomeVisit = () => useHomeVisitMutation(homeVisitsApi.complete);
export const useHomeVisitMissed = () => useHomeVisitMutation(homeVisitsApi.missed);
export const useLinkCollection = () => useHomeVisitMutation(homeVisitsApi.linkCollection);
export const useUnlinkCollection = () => useHomeVisitMutation(homeVisitsApi.unlinkCollection);
export const useUpdateHomeVisitSettings = () => useHomeVisitMutation(homeVisitsApi.updateSettings);
