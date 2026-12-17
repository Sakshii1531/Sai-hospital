import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type HomeCollection = Schemas['HomeCollectionBooking'];
export type HomeCollectionStatus = HomeCollection['status'];
export type HomeCollectionPaymentStatus = HomeCollection['paymentStatus'];
export type HomeSample = HomeCollection['samples'][number];
export type SampleStatus = HomeSample['status'];
export type HomeReport = Schemas['HomeCollectionReport'];
export type PatientAddress = Schemas['PatientAddress'];
export type AddressInput = Schemas['CreateAddressRequest'];
export type Technician = Schemas['Technician'];
export type TechnicianOption = Schemas['TechnicianOption'];
export type HomeCollectionRefund = Schemas['HomeCollectionRefund'];
export type LabSample = Schemas['LabSample'];
export type ReportQueueItem = Schemas['ReportQueueItem'];
export type HomeCollectionSettings = Schemas['HomeCollectionSettings'];
export type HomeCollectionSettingsInput = Schemas['UpdateHomeCollectionSettingsRequest'];
export type HomeCollectionActivity = Schemas['HomeCollectionActivity'];
export type SlotDay = Schemas['SlotDay'];
export type Quote = Schemas['HomeCollectionQuote'];
export type CollectInput = Schemas['CollectSamplesRequest'];
export type FailureReason = NonNullable<HomeCollection['failure']>['reason'];
export type RejectionReason = Schemas['RejectSampleRequest']['reason'];
export type IdProofType = NonNullable<CollectInput['idProofType']>;
export type AttentionFilter = keyof Schemas['HomeCollectionSummary']['attention'];

const BASE = '/home-collection';

export const hcKeys = {
  all: ['home-collection'] as const,
  config: ['home-collection', 'config'] as const,
  addresses: ['home-collection', 'addresses'] as const,
  booking: (id: string) => ['home-collection', 'booking', id] as const,
  mine: (params: QueryOf<'/home-collection/bookings/mine'>) => ['home-collection', 'mine', params] as const,
  list: (params: QueryOf<'/home-collection/bookings'>) => ['home-collection', 'list', params] as const,
  summary: ['home-collection', 'summary'] as const,
  settings: ['home-collection', 'settings'] as const,
  technicians: (params: QueryOf<'/home-collection/technicians'>) => ['home-collection', 'technicians', params] as const,
  options: (id: string) => ['home-collection', 'options', id] as const,
  activity: (id: string) => ['home-collection', 'activity', id] as const,
  refunds: (params: QueryOf<'/home-collection/refunds'>) => ['home-collection', 'refunds', params] as const,
  samples: (params: QueryOf<'/home-collection/samples'>) => ['home-collection', 'samples', params] as const,
  reportQueue: ['home-collection', 'report-queue'] as const,
};

/** A new id per visit update, so a double click or retried request is applied once. */
export const newEventId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const hcApi = {
  config: () => http.get<Schemas['HomeCollectionConfig']>(`${BASE}/config`),
  serviceability: (pincode: string) =>
    http.get<Schemas['Serviceability']>(`${BASE}/serviceability`, { params: { pincode } }),

  addresses: () => http.get<PatientAddress[]>(`${BASE}/addresses`),
  createAddress: (body: AddressInput) => http.post<PatientAddress>(`${BASE}/addresses`, body),
  updateAddress: ({ id, ...body }: { id: string } & Schemas['UpdateAddressRequest']) =>
    http.patch<PatientAddress>(`${BASE}/addresses/${id}`, body),
  removeAddress: (id: string) => http.delete(`${BASE}/addresses/${id}`),

  slots: (params: QueryOf<'/home-collection/slots'>) => http.get<SlotDay>(`${BASE}/slots`, { params }),
  quote: (body: Schemas['HomeCollectionQuoteRequest']) => http.post<Quote>(`${BASE}/quote`, body),
  create: (body: Schemas['CreateHomeCollectionRequest']) => http.post<HomeCollection>(`${BASE}/bookings`, body),
  mine: (params: QueryOf<'/home-collection/bookings/mine'>) =>
    http.getPage<HomeCollection>(`${BASE}/bookings/mine`, { params }),
  get: (id: string) => http.get<HomeCollection>(`${BASE}/bookings/${id}`),
  cancel: ({ id, ...body }: { id: string } & Schemas['CancelHomeCollectionRequest']) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/cancel`, body),
  reschedule: ({ id, ...body }: { id: string } & Schemas['RescheduleHomeCollectionRequest']) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/reschedule`, body),
  payOnCollection: (id: string) => http.post<HomeCollection>(`${BASE}/bookings/${id}/pay-on-collection`),
  /** After a missed collection: test at the hospital lab instead, on a day within the validity. */
  visitLab: ({ id, date }: { id: string; date: string }) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/visit-lab`, { date }),
  reportLink: ({ id, reportId }: { id: string; reportId: string }) =>
    http.get<Schemas['HomeCollectionReportLink']>(`${BASE}/bookings/${id}/reports/${reportId}/link`),

  // Admin
  list: (params: QueryOf<'/home-collection/bookings'>) => http.getPage<HomeCollection>(`${BASE}/bookings`, { params }),
  summary: () => http.get<Schemas['HomeCollectionSummary']>(`${BASE}/summary`),
  activity: (id: string) => http.get<HomeCollectionActivity[]>(`${BASE}/bookings/${id}/activity`),
  technicianOptions: (id: string) => http.get<TechnicianOption[]>(`${BASE}/bookings/${id}/technicians`),
  approve: (id: string) => http.post<HomeCollection>(`${BASE}/bookings/${id}/approve`),
  reject: ({ id, reason }: { id: string; reason: string }) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/reject`, { reason }),
  assign: ({ id, technicianId }: { id: string; technicianId: string }) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/assign`, { technicianId }),
  refund: ({ id, ...body }: { id: string } & Schemas['ManualRefundRequest']) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/refunds`, body),
  settings: () => http.get<HomeCollectionSettings>(`${BASE}/settings`),
  updateSettings: (body: HomeCollectionSettingsInput) =>
    http.patch<Schemas['HomeCollectionSettingsSaved']>(`${BASE}/settings`, body),
  technicians: (params: QueryOf<'/home-collection/technicians'>) =>
    http.getPage<Technician>(`${BASE}/technicians`, { params }),
  createTechnician: (body: Schemas['CreateTechnicianRequest']) => http.post<Technician>(`${BASE}/technicians`, body),
  updateTechnician: ({ id, ...body }: { id: string } & Schemas['UpdateTechnicianRequest']) =>
    http.patch<Schemas['TechnicianUpdated']>(`${BASE}/technicians/${id}`, body),
  refunds: (params: QueryOf<'/home-collection/refunds'>) =>
    http.getPage<HomeCollectionRefund>(`${BASE}/refunds`, { params }),
  retryRefund: (id: string) => http.post<HomeCollectionRefund>(`${BASE}/refunds/${id}/retry`),
  refundProcessed: ({ id, reference }: { id: string; reference: string }) =>
    http.post<HomeCollectionRefund>(`${BASE}/refunds/${id}/processed`, { reference }),

  // The visit (admin records what the technician reports)
  visit: ({ id, action, body }: VisitAction) =>
    http.post<HomeCollection>(`${BASE}/bookings/${id}/visit/${action}`, body),

  // Laboratory
  samples: (params: QueryOf<'/home-collection/samples'>) => http.getPage<LabSample>(`${BASE}/samples`, { params }),
  sampleStatus: ({ id, ...body }: { id: string } & Schemas['SampleStatusRequest']) =>
    http.post<LabSample>(`${BASE}/samples/${id}/status`, body),
  rejectSample: ({ id, ...body }: { id: string } & Schemas['RejectSampleRequest']) =>
    http.post<LabSample>(`${BASE}/samples/${id}/reject`, body),
  uploadReport: ({ id, file, testIds }: { id: string; file: File; testIds: string[] }) => {
    const form = new FormData();
    form.append('testIds', testIds.join(','));
    form.append('file', file);
    return http.post<HomeCollection>(`${BASE}/bookings/${id}/reports`, form);
  },
  reportQueue: () => http.get<ReportQueueItem[]>(`${BASE}/reports`),
  releaseReport: (id: string) => http.post<HomeReport>(`${BASE}/reports/${id}/release`),
  rejectReport: ({ id, note }: { id: string; note: string }) =>
    http.post<HomeReport>(`${BASE}/reports/${id}/reject`, { note }),
};

export type VisitAction =
  | { id: string; action: 'status'; body: Schemas['VisitStatusRequest'] }
  | { id: string; action: 'delay'; body: Schemas['VisitDelayRequest'] }
  | { id: string; action: 'collect'; body: CollectInput }
  | { id: string; action: 'fail'; body: { reason: FailureReason; note?: string; clientEventId: string; occurredAt?: string } }
  | { id: string; action: 'handover'; body: { clientEventId: string; occurredAt?: string } };

// ─── Queries ──────────────────────────────────────────────────────────────────

export const useHomeCollectionConfig = () =>
  useQuery({ queryKey: hcKeys.config, queryFn: hcApi.config, staleTime: 5 * 60_000 });

export const useAddresses = (enabled = true) =>
  useQuery({ queryKey: hcKeys.addresses, queryFn: hcApi.addresses, enabled });

export const useServiceability = (pincode: string) =>
  useQuery({
    queryKey: ['home-collection', 'serviceability', pincode],
    queryFn: () => hcApi.serviceability(pincode),
    enabled: /^\d{6}$/.test(pincode),
    staleTime: 60_000,
  });

export const useSlots = (params: QueryOf<'/home-collection/slots'>, enabled = true) =>
  useQuery({
    queryKey: ['home-collection', 'slots', params],
    queryFn: () => hcApi.slots(params),
    enabled: enabled && Boolean(params.date) && Boolean(params.pincode || params.branchId),
    // Places go quickly: keep the picture fresh.
    refetchInterval: 60_000,
  });

export const useQuote = (body: Schemas['HomeCollectionQuoteRequest'], enabled: boolean) =>
  useQuery({
    queryKey: ['home-collection', 'quote', body],
    queryFn: () => hcApi.quote(body),
    enabled: enabled && body.testIds.length > 0 && /^\d{6}$/.test(body.pincode),
  });

export const useMyHomeCollections = (params: QueryOf<'/home-collection/bookings/mine'>) =>
  useQuery({ queryKey: hcKeys.mine(params), queryFn: () => hcApi.mine(params), placeholderData: keepPreviousData });

export const useHomeCollection = (id: string | undefined, options: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: hcKeys.booking(id ?? ''),
    queryFn: () => hcApi.get(id!),
    enabled: Boolean(id),
    ...options,
  });

export const useHomeCollections = (
  params: QueryOf<'/home-collection/bookings'>,
  options: { enabled?: boolean } = {},
) =>
  useQuery({
    queryKey: hcKeys.list(params),
    queryFn: () => hcApi.list(params),
    placeholderData: keepPreviousData,
    ...options,
  });

export const useHomeCollectionSummary = () =>
  useQuery({ queryKey: hcKeys.summary, queryFn: hcApi.summary, refetchInterval: 60_000 });

export const useBookingActivity = (id: string) =>
  useQuery({ queryKey: hcKeys.activity(id), queryFn: () => hcApi.activity(id) });

export const useTechnicianOptions = (id: string, enabled: boolean) =>
  useQuery({ queryKey: hcKeys.options(id), queryFn: () => hcApi.technicianOptions(id), enabled });

export const useHomeCollectionSettings = () => useQuery({ queryKey: hcKeys.settings, queryFn: hcApi.settings });

export const useTechnicians = (params: QueryOf<'/home-collection/technicians'>) =>
  useQuery({
    queryKey: hcKeys.technicians(params),
    queryFn: () => hcApi.technicians(params),
    placeholderData: keepPreviousData,
  });

export const useRefunds = (params: QueryOf<'/home-collection/refunds'>) =>
  useQuery({ queryKey: hcKeys.refunds(params), queryFn: () => hcApi.refunds(params), placeholderData: keepPreviousData });

export const useLabSamples = (params: QueryOf<'/home-collection/samples'>) =>
  useQuery({
    queryKey: hcKeys.samples(params),
    queryFn: () => hcApi.samples(params),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

export const useReportQueue = () => useQuery({ queryKey: hcKeys.reportQueue, queryFn: hcApi.reportQueue });

// ─── Mutations ────────────────────────────────────────────────────────────────

/** Any change to a booking can move it in every list: refresh the whole feature. */
export function useHcMutation<TVars, TResult>(mutationFn: (vars: TVars) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: hcKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['inbox'] }),
      ]),
  });
}

export const useCreateHomeCollection = () => useHcMutation(hcApi.create);
export const useCancelHomeCollection = () => useHcMutation(hcApi.cancel);
export const useRescheduleHomeCollection = () => useHcMutation(hcApi.reschedule);
export const usePayOnCollection = () => useHcMutation(hcApi.payOnCollection);
export const useVisitLabInstead = () => useHcMutation(hcApi.visitLab);
export const useCreateAddress = () => useHcMutation(hcApi.createAddress);
export const useUpdateAddress = () => useHcMutation(hcApi.updateAddress);
export const useRemoveAddress = () => useHcMutation(hcApi.removeAddress);
export const useApproveBooking = () => useHcMutation(hcApi.approve);
export const useRejectBooking = () => useHcMutation(hcApi.reject);
export const useAssignTechnician = () => useHcMutation(hcApi.assign);
export const useManualRefund = () => useHcMutation(hcApi.refund);
export const useUpdateHcSettings = () => useHcMutation(hcApi.updateSettings);
export const useCreateTechnician = () => useHcMutation(hcApi.createTechnician);
export const useUpdateTechnician = () => useHcMutation(hcApi.updateTechnician);
export const useRetryRefund = () => useHcMutation(hcApi.retryRefund);
export const useRefundProcessed = () => useHcMutation(hcApi.refundProcessed);
export const useSampleStatus = () => useHcMutation(hcApi.sampleStatus);
export const useRejectSample = () => useHcMutation(hcApi.rejectSample);
export const useUploadHcReport = () => useHcMutation(hcApi.uploadReport);
export const useReleaseReport = () => useHcMutation(hcApi.releaseReport);
export const useVisitAction = () => useHcMutation(hcApi.visit);
export const useRejectReport = () => useHcMutation(hcApi.rejectReport);

/** Opens a report (tab opened first, inside the click, so popup blockers allow it). */
export function useOpenHcReport() {
  return useMutation({
    mutationFn: async (ids: { id: string; reportId: string }) => {
      const tab = window.open('', '_blank');
      try {
        const { url } = await hcApi.reportLink(ids);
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
