import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiClient, http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { linkedFile, viewFile } from '@/lib/file-viewer';
import type { DoctorLab, LabOrder, LabQueue, QueryOf, SampleCard, Schemas } from '@/types/api';

const BASE = '/diagnostics/orders';

export const labOrderKeys = {
  all: ['lab-orders'] as const,
  list: (params: QueryOf<'/diagnostics/orders'>) => ['lab-orders', 'list', params] as const,
  mine: (params: QueryOf<'/diagnostics/orders/mine'>) => ['lab-orders', 'mine', params] as const,
  one: (id: string) => ['lab-orders', 'one', id] as const,
  queue: (params: QueryOf<'/bookings/lab-queue'>) => ['lab-orders', 'queue', params] as const,
  ofMyPatients: (date?: string, doctorId?: string) => ['lab-orders', 'my-patients', date, doctorId] as const,
  card: (id: string) => ['lab-orders', 'card', id] as const,
  reportFile: (id: string, reportId: string) => ['lab-orders', 'report-file', id, reportId] as const,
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
  ofMyPatients: (date?: string, doctorId?: string) =>
    http.get<DoctorLab[]>('/bookings/my-day', { params: { date, doctorId } }),
  card: (id: string) => http.get<SampleCard>(`/bookings/lab-queue/${id}`),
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
  reportFile: async ({ id, reportId }: { id: string; reportId: string }) =>
    (
      await apiClient.get<Blob>(`${BASE}/${id}/reports/${reportId}/file`, {
        responseType: 'blob',
        timeout: 120_000,
      })
    ).data,
};

/** A report's file, to show in the page (a file never changes, so it is fetched once). */
export function useReportFile(ids: { id: string; reportId: string } | null) {
  return useQuery({
    queryKey: labOrderKeys.reportFile(ids?.id ?? '', ids?.reportId ?? ''),
    queryFn: () => labOrdersApi.reportFile(ids!),
    enabled: ids !== null,
    staleTime: Infinity,
    gcTime: 60_000,
  });
}

export function useLabOrders(params: QueryOf<'/diagnostics/orders'>, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: labOrderKeys.list(params),
    queryFn: () => labOrdersApi.list(params),
    placeholderData: keepPreviousData,
    ...options,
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
/** One person at the sample counter (lab staff), kept up to date while open. */
export function useSampleCard(orderId: string | undefined) {
  return useQuery({
    queryKey: labOrderKeys.card(orderId ?? ''),
    queryFn: () => labOrdersApi.card(orderId!),
    enabled: Boolean(orderId),
    refetchInterval: 15_000,
  });
}

export function useLabQueue(params: QueryOf<'/bookings/lab-queue'>) {
  return useQuery({
    queryKey: labOrderKeys.queue(params),
    queryFn: () => labOrdersApi.queue(params),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

/** How far the lab tests booked with a doctor's visits of a day are (the account's own doctor, or `doctorId`). */
export function useLabsOfMyPatients(date?: string, doctorId?: string) {
  return useQuery({
    queryKey: labOrderKeys.ofMyPatients(date, doctorId),
    queryFn: () => labOrdersApi.ofMyPatients(date, doctorId),
    refetchInterval: 30_000,
  });
}

export const useCancelLabTest = () => useLabOrderMutation(labOrdersApi.cancelTest);
export const useCreateLabOrder = () => useLabOrderMutation(labOrdersApi.create);
export const useCancelLabOrder = () => useLabOrderMutation(labOrdersApi.cancel);
export const useSetLabOrderStatus = () => useLabOrderMutation(labOrdersApi.setStatus);
export const useUploadReport = () => useLabOrderMutation(labOrdersApi.uploadReport);
export const useRemoveReport = () => useLabOrderMutation(labOrdersApi.removeReport);

/** Saves a report file to the device, under its uploaded name. */
export function useDownloadReport() {
  return useMutation({
    mutationFn: ({ id, reportId, fileName }: { id: string; reportId: string; fileName: string }) =>
      downloadFile(`${BASE}/${id}/reports/${reportId}/file`, fileName),
  });
}

/** Shows a report in the file viewer. */
export function useOpenReport() {
  return useMutation({
    mutationFn: async (ids: { id: string; reportId: string }) =>
      viewFile({
        title: 'Lab report',
        load: linkedFile(async () => (await labOrdersApi.reportLink(ids)).url),
      }),
  });
}
