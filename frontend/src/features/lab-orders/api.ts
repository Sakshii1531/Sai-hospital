import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { LabOrder, QueryOf, Schemas } from '@/types/api';

const BASE = '/diagnostics/orders';

export const labOrderKeys = {
  all: ['lab-orders'] as const,
  list: (params: QueryOf<'/diagnostics/orders'>) => ['lab-orders', 'list', params] as const,
  mine: (params: QueryOf<'/diagnostics/orders/mine'>) => ['lab-orders', 'mine', params] as const,
  one: (id: string) => ['lab-orders', 'one', id] as const,
};

export const labOrdersApi = {
  list: (params: QueryOf<'/diagnostics/orders'>) => http.getPage<LabOrder>(BASE, { params }),
  mine: (params: QueryOf<'/diagnostics/orders/mine'>) => http.getPage<LabOrder>(`${BASE}/mine`, { params }),
  get: (id: string) => http.get<LabOrder>(`${BASE}/${id}`),
  create: (body: Schemas['CreateLabOrderRequest']) => http.post<LabOrder>(BASE, body),
  cancel: ({ id, reason }: { id: string; reason?: string }) =>
    http.post<LabOrder>(`${BASE}/${id}/cancel`, { reason }),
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
        queryClient.invalidateQueries({ queryKey: labOrderKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  });
}

/** One lab order (the patient's own, or any for admins). */
export function useLabOrder(id: string) {
  return useQuery({ queryKey: labOrderKeys.one(id), queryFn: () => labOrdersApi.get(id) });
}

export const useCreateLabOrder = () => useLabOrderMutation(labOrdersApi.create);
export const useCancelLabOrder = () => useLabOrderMutation(labOrdersApi.cancel);
export const useSetLabOrderStatus = () => useLabOrderMutation(labOrdersApi.setStatus);
export const useUploadReport = () => useLabOrderMutation(labOrdersApi.uploadReport);
export const useRemoveReport = () => useLabOrderMutation(labOrdersApi.removeReport);

/**
 * Opens a report in a new tab. The tab is opened before the (async) link request so
 * popup blockers treat it as part of the click.
 */
export function useOpenReport() {
  return useMutation({
    mutationFn: async (ids: { id: string; reportId: string }) => {
      const tab = window.open('', '_blank');
      try {
        const { url } = await labOrdersApi.reportLink(ids);
        if (tab) {
          tab.opener = null;
          tab.location.href = url;
        } else {
          window.location.href = url;
        }
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
  });
}
