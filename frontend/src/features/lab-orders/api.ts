import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { openInNewTab } from '@/lib/open-tab';
import type { DoctorLab, LabOrder, LabQueue, QueryOf, Schemas } from '@/types/api';

const BASE = '/diagnostics/orders';

export const labOrderKeys = {
  all: ['lab-orders'] as const,
  list: (params: QueryOf<'/diagnostics/orders'>) => ['lab-orders', 'list', params] as const,
  mine: (params: QueryOf<'/diagnostics/orders/mine'>) => ['lab-orders', 'mine', params] as const,
  one: (id: string) => ['lab-orders', 'one', id] as const,
  queue: (params: QueryOf<'/bookings/lab-queue'>) => ['lab-orders', 'queue', params] as const,
  ofMyPatients: (date?: string) => ['lab-orders', 'my-patients', date] as const,
};

export const labOrdersApi = {
  list: (params: QueryOf<'/diagnostics/orders'>) => http.getPage<LabOrder>(BASE, { params }),
  mine: (params: QueryOf<'/diagnostics/orders/mine'>) => http.getPage<LabOrder>(`${BASE}/mine`, { params }),
  get: (id: string) => http.get<LabOrder>(`${BASE}/${id}`),
  create: (body: Schemas['CreateLabOrderRequest']) => http.post<LabOrder>(BASE, body),
  cancel: ({ id, reason }: { id: string; reason?: string }) =>
    http.post<LabOrder>(`${BASE}/${id}/cancel`, { reason }),
  cancelTest: ({ id, testId }: { id: string; testId: string }) =>
    http.post<LabOrder>(`${BASE}/${id}/tests/${testId}/cancel`, {}),
  queue: (params: QueryOf<'/bookings/lab-queue'>) => http.get<LabQueue>('/bookings/lab-queue', { params }),
  ofMyPatients: (date?: string) => http.get<DoctorLab[]>('/bookings/my-day', { params: { date } }),
  setStatus: ({ id, ...body }: { id: string } & Schemas['UpdateLabOrderStatusRequest']) =>
    http.patch<LabOrder>(`${BASE}/${id}/status`, body),
  uploadReport: ({ id, file }: { id: string; file: File }) => {
    const form = new FormData();
    form.append('file', file);
    return http.post<LabOrder>(`${BASE}/${id}/reports`, form);
  },
  removeReport: ({ id, reportId }: { id: string; reportId: string }) =>
    http.delete<LabOrder>(`${BASE}/${id}/reports/${reportId}`),
  reportLink: ({ id, reportId }: { id: string; reportId: string }) =>
    http.get<Schemas['ReportLink']>(`${BASE}/${id}/reports/${reportId}/link`),
};

export function useLabOrders(params: QueryOf<'/diagnostics/orders'>) {
  return useQuery({
    queryKey: labOrderKeys.list(params),
    queryFn: () => labOrdersApi.list(params),
    placeholderData: keepPreviousData,
  });
}

export function useMyLabOrders(params: QueryOf<'/diagnostics/orders/mine'>) {
  return useQuery({
    queryKey: labOrderKeys.mine(params),
    queryFn: () => labOrdersApi.mine(params),
    placeholderData: keepPreviousData,
  });
}

function useLabOrderMutation<TVars>(mutationFn: (vars: TVars) => Promise<LabOrder>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        // Combined bookings show the same orders; a cancelled test can give money back.
        ...[labOrderKeys.all, ['bookings'], ['dashboard'], ['payments', 'mine']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ]),
  });
}

/** One lab order (the patient's own, or any for admins). */
export function useLabOrder(id: string) {
  return useQuery({ queryKey: labOrderKeys.one(id), queryFn: () => labOrdersApi.get(id) });
}

/** The sample collection queue of a day, refreshed every 15 seconds. */
export function useLabQueue(params: QueryOf<'/bookings/lab-queue'>) {
  return useQuery({
    queryKey: labOrderKeys.queue(params),
    queryFn: () => labOrdersApi.queue(params),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

/** A doctor's account: how far the lab tests booked with their visits of a day are. */
export function useLabsOfMyPatients(date?: string) {
  return useQuery({
    queryKey: labOrderKeys.ofMyPatients(date),
    queryFn: () => labOrdersApi.ofMyPatients(date),
    refetchInterval: 30_000,
  });
}

export const useCancelLabTest = () => useLabOrderMutation(labOrdersApi.cancelTest);
export const useCreateLabOrder = () => useLabOrderMutation(labOrdersApi.create);
export const useCancelLabOrder = () => useLabOrderMutation(labOrdersApi.cancel);
export const useSetLabOrderStatus = () => useLabOrderMutation(labOrdersApi.setStatus);
export const useUploadReport = () => useLabOrderMutation(labOrdersApi.uploadReport);
export const useRemoveReport = () => useLabOrderMutation(labOrdersApi.removeReport);

/** Opens a report in a new tab. */
export function useOpenReport() {
  return useMutation({
    mutationFn: (ids: { id: string; reportId: string }) =>
      openInNewTab(async () => (await labOrdersApi.reportLink(ids)).url),
  });
}
