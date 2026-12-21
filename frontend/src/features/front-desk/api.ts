import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import type { DeskArrival, DeskArrivalDetails, DeskDoctor, DeskPart, QueryOf, Schemas } from '@/types/api';

type QuoteParams = QueryOf<'/front-desk/quote'>;

export interface DeskActionInput {
  id: string;
  action: 'check-in' | 'undo-check-in';
  parts?: DeskPart[];
}

/**
 * Every request is for the account's own branch, decided by the server. Only an administrator,
 * who has none, says which one with `branchId`.
 */
export const deskKeys = {
  all: ['front-desk'] as const,
  today: (branchId?: string, search?: string) => [...deskKeys.all, 'today', branchId, search] as const,
  branches: () => [...deskKeys.all, 'branches'] as const,
  doctors: (branchId?: string) => [...deskKeys.all, 'doctors', branchId] as const,
  arrival: (id: string, branchId?: string) => [...deskKeys.all, 'arrival', id, branchId] as const,
  patient: (mobile: string) => [...deskKeys.all, 'patient', mobile] as const,
  quote: (params: Partial<QuoteParams>) => [...deskKeys.all, 'quote', params] as const,
};

export const deskApi = {
  branches: () => http.get<Schemas['DeskBranch'][]>('/front-desk/branches'),
  today: (branchId?: string, search?: string) =>
    http.get<Schemas['DeskToday']>('/front-desk/today', { params: { branchId, search } }),
  doctors: (branchId?: string) => http.get<DeskDoctor[]>('/front-desk/doctors', { params: { branchId } }),
  patient: (mobile: string, branchId?: string) =>
    http.get<Schemas['DeskPatient']>('/front-desk/patient', { params: { mobile, branchId } }),
  quote: (params: QuoteParams) => http.get<{ baseFee: number; fee: number }>('/front-desk/quote', { params }),
  arrival: (id: string, branchId?: string) =>
    http.get<DeskArrivalDetails>(`/front-desk/arrivals/${id}`, { params: { branchId } }),
  walkIn: (branchId: string | undefined, body: Schemas['WalkInRequest']) =>
    http.post<DeskArrival>('/front-desk/walk-ins', body, { params: { branchId } }),
  /** Without `parts`: everything in the booking that can be done now. */
  act: (branchId: string | undefined, { id, action, parts }: DeskActionInput) =>
    http.post<DeskArrival>(`/front-desk/arrivals/${id}/${action}`, parts ? { parts } : {}, {
      params: { branchId },
    }),
  pay: (branchId: string | undefined, id: string, body: Schemas['DeskPaymentRequest']) =>
    http.post<DeskArrival>(`/front-desk/arrivals/${id}/payment`, body, { params: { branchId } }),
  refund: (branchId: string | undefined, id: string) =>
    http.post<DeskArrival>(`/front-desk/arrivals/${id}/refund`, undefined, { params: { branchId } }),
  invoice: (branchId: string | undefined, id: string) =>
    downloadFile(`/front-desk/arrivals/${id}/invoice.pdf`, 'invoice.pdf', { branchId }),
};

/**
 * The branches whose desk the account may work (every one for an administrator, else its own),
 * each with today's bookings: the sidebar's Front desk subsections. Kept live like the desk itself.
 */
export function useDeskBranches({ enabled = true } = {}) {
  return useQuery({
    queryKey: deskKeys.branches(),
    queryFn: deskApi.branches,
    enabled,
    refetchInterval: 30_000,
  });
}

/** Today's arrivals, or what a search finds; refreshed every 15 seconds. */
export function useDeskToday(branchId?: string, search?: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: deskKeys.today(branchId, search),
    queryFn: () => deskApi.today(branchId, search),
    enabled,
    // While typing a search or after an action, not while another branch's list loads.
    placeholderData: (previous, query) => (query?.queryKey[2] === branchId ? previous : undefined),
    refetchInterval: 15_000,
  });
}

export function useDeskDoctors(branchId?: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: deskKeys.doctors(branchId),
    queryFn: () => deskApi.doctors(branchId),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useDeskArrival(id: string, branchId?: string) {
  return useQuery({
    queryKey: deskKeys.arrival(id, branchId),
    queryFn: () => deskApi.arrival(id, branchId),
    refetchInterval: 15_000,
  });
}

export function useDeskPatient(mobile: string | null, branchId?: string) {
  return useQuery({
    queryKey: deskKeys.patient(mobile ?? ''),
    queryFn: () => deskApi.patient(mobile!, branchId),
    enabled: mobile !== null,
  });
}

export function useDeskQuote(params: Partial<QuoteParams>, { enabled = true } = {}) {
  return useQuery({
    queryKey: deskKeys.quote(params),
    queryFn: () => deskApi.quote(params as QuoteParams),
    enabled: enabled && Boolean(params.doctorId),
  });
}

/** Any of these changes the day's list and the doctors' queues. */
function useDeskMutation<TVars>(mutationFn: (vars: TVars) => Promise<DeskArrival>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deskKeys.all }),
  });
}

export const useWalkIn = (branchId?: string) =>
  useDeskMutation((body: Schemas['WalkInRequest']) => deskApi.walkIn(branchId, body));
export const useDeskAction = (branchId?: string) =>
  useDeskMutation((input: DeskActionInput) => deskApi.act(branchId, input));
export const useDeskRefund = (branchId?: string) =>
  useDeskMutation((id: string) => deskApi.refund(branchId, id));
export const useDeskPayment = (branchId?: string) =>
  useDeskMutation(({ id, ...body }: { id: string } & Schemas['DeskPaymentRequest']) =>
    deskApi.pay(branchId, id, body),
  );
export const useDeskInvoice = (branchId?: string) =>
  useMutation({ mutationFn: (id: string) => deskApi.invoice(branchId, id) });
