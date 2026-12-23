import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { apiFile, linkedFile, viewFile } from '@/lib/file-viewer';
import type {
  Consultation,
  JoinRoom,
  Prescription,
  PrescriptionListItem,
  QueryOf,
  RoomState,
  Schemas,
  TeleconsultSettings,
} from '@/types/api';

type MineParams = QueryOf<'/teleconsult/consultations/mine'>;
type ListParams = QueryOf<'/teleconsult/consultations'>;
type PrescriptionParams = QueryOf<'/visits/prescriptions/mine'>;

const base = '/teleconsult/consultations';

/**
 * The payment deadline in this device's own time, from the server's seconds left. A phone whose
 * clock is wrong would otherwise see a fresh booking as run out (or the reverse).
 */
const onThisClock = (c: Consultation): Consultation =>
  c.holdSecondsLeft === undefined
    ? c
    : { ...c, holdExpiresAt: new Date(Date.now() + c.holdSecondsLeft * 1000).toISOString() };

export const teleconsultKeys = {
  all: ['teleconsult'] as const,
  settings: ['teleconsult', 'settings'] as const,
  myDoctor: ['teleconsult', 'me', 'doctor'] as const,
  mine: (params: MineParams) => ['teleconsult', 'mine', params] as const,
  list: (params: ListParams) => ['teleconsult', 'list', params] as const,
  one: (id: string) => ['teleconsult', 'one', id] as const,
  history: (id: string) => ['teleconsult', 'history', id] as const,
  prescription: (id: string) => ['teleconsult', 'prescription', id] as const,
  myPrescriptions: (params: PrescriptionParams) => ['teleconsult', 'prescriptions', params] as const,
};

export const teleconsultApi = {
  settings: () => http.get<TeleconsultSettings>('/teleconsult/settings'),
  updateSettings: (body: Schemas['UpdateTeleconsultSettingsRequest']) =>
    http.patch<TeleconsultSettings>('/teleconsult/settings', body),
  myDoctor: () => http.get<{ doctor: { id: string; name: string } | null }>('/teleconsult/me/doctor'),
  book: (body: Schemas['BookConsultationRequest']) => http.post<Consultation>(base, body),
  mine: async (params: MineParams) => {
    const page = await http.getPage<Consultation>(`${base}/mine`, { params });
    return { ...page, items: page.items.map(onThisClock) };
  },
  list: (params: ListParams) => http.getPage<Consultation>(base, { params }),
  get: async (id: string) => onThisClock(await http.get<Consultation>(`${base}/${id}`)),
  discard: ({ id }: { id: string }) => http.post<{ discarded: boolean }>(`${base}/${id}/discard`),
  history: (id: string) =>
    http.get<{
      items: {
        consultationId: string;
        date: string;
        doctor: { id: string; name: string };
        status: Consultation['status'];
        symptoms: string;
        diagnosis?: string;
      }[];
    }>(`${base}/${id}/history`),
  upload: ({ id, file }: { id: string; file: File }) => {
    const form = new FormData();
    form.append('file', file);
    return http.post<Consultation>(`${base}/${id}/attachments`, form);
  },
  removeAttachment: ({ id, attachmentId }: { id: string; attachmentId: string }) =>
    http.delete<Consultation>(`${base}/${id}/attachments/${attachmentId}`),
  attachmentLink: ({ id, attachmentId }: { id: string; attachmentId: string }) =>
    http.get<{ url: string; expiresAt: string }>(`${base}/${id}/attachments/${attachmentId}/link`),
  join: ({ id, ...body }: { id: string } & Schemas['JoinRoomRequest']) =>
    http.post<JoinRoom>(`${base}/${id}/join`, body),
  poll: ({ id, after }: { id: string; after: number }) =>
    http.post<RoomState>(`${base}/${id}/poll`, { after }),
  signal: ({ id, ...body }: { id: string } & Schemas['SendSignalRequest']) =>
    http.post<{ seq: number }>(`${base}/${id}/signals`, body),
  leave: (id: string) => http.post<{ left: boolean }>(`${base}/${id}/leave`),
  complete: ({ id, notes }: { id: string; notes?: string }) =>
    http.post<Consultation>(`${base}/${id}/complete`, { notes }),
  doctorUnavailable: ({ id, reason }: { id: string; reason: string }) =>
    http.post<Consultation>(`${base}/${id}/doctor-unavailable`, { reason }),
  cancel: ({ id, ...body }: { id: string } & Schemas['CancelConsultationRequest']) =>
    http.post<Consultation>(`${base}/${id}/cancel`, body),
  reschedule: ({ id, ...body }: { id: string } & Schemas['RescheduleConsultationRequest']) =>
    http.post<Consultation>(`${base}/${id}/reschedule`, body),
  retryRefund: ({ id }: { id: string }) => http.post<Consultation>(`${base}/${id}/refund/retry`),
  confirmRefund: ({ id }: { id: string }) => http.post<Consultation>(`${base}/${id}/refund/confirm`),
  prescription: (id: string) => http.get<Prescription>(`${base}/${id}/prescription`),
  savePrescription: ({ id, ...body }: { id: string } & Schemas['SavePrescriptionRequest']) =>
    http.put<Prescription>(`${base}/${id}/prescription`, body),
  downloadPrescription: (id: string) => downloadFile(`${base}/${id}/prescription.pdf`, 'prescription.pdf'),
  /** Opens the prescription PDF in a new tab, to read. */
  viewPrescription: (id: string) =>
    viewFile({
      title: 'Prescription',
      fileName: 'prescription.pdf',
      load: apiFile(`${base}/${id}/prescription.pdf`),
    }),
  myPrescriptions: (params: PrescriptionParams) =>
    http.getPage<PrescriptionListItem>('/visits/prescriptions/mine', { params }),
};

export function useTeleconsultSettings() {
  return useQuery({
    queryKey: teleconsultKeys.settings,
    queryFn: teleconsultApi.settings,
    staleTime: 60_000,
  });
}

/** The doctor the signed-in staff account runs consultations as (null: not linked). */
export function useMyDoctor({ enabled = true } = {}) {
  return useQuery({
    queryKey: teleconsultKeys.myDoctor,
    queryFn: teleconsultApi.myDoctor,
    enabled,
    staleTime: 30_000,
  });
}

export function useMyConsultations(params: MineParams) {
  return useQuery({
    queryKey: teleconsultKeys.mine(params),
    queryFn: () => teleconsultApi.mine(params),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000, // statuses move with the clock (reminders, waiting room, missed)
  });
}

export function useConsultations(params: ListParams, { enabled = true, refetchInterval = 30_000 } = {}) {
  return useQuery({
    queryKey: teleconsultKeys.list(params),
    queryFn: () => teleconsultApi.list(params),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval,
    refetchIntervalInBackground: true,
  });
}

/** One consultation, kept fresh (statuses move with time and with the other side's actions). */
export function useConsultation(id: string, { refetchInterval = 15_000 } = {}) {
  return useQuery({
    queryKey: teleconsultKeys.one(id),
    queryFn: () => teleconsultApi.get(id),
    // While the payment is open, its result (or the hold running out) should show quickly.
    refetchInterval: (query) =>
      query.state.data?.status === 'awaiting_payment' ? Math.min(5_000, refetchInterval) : refetchInterval,
  });
}

export function usePatientHistory(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: teleconsultKeys.history(id),
    queryFn: () => teleconsultApi.history(id),
    enabled,
  });
}

export function usePrescription(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: teleconsultKeys.prescription(id),
    queryFn: () => teleconsultApi.prescription(id),
    enabled,
    retry: false,
  });
}

export function useMyPrescriptions(params: PrescriptionParams) {
  return useQuery({
    queryKey: teleconsultKeys.myPrescriptions(params),
    queryFn: () => teleconsultApi.myPrescriptions(params),
    placeholderData: keepPreviousData,
  });
}

/** Any change to a consultation can change lists, slots, payments and the appointment it holds. */
function useTeleconsultMutation<TVars, TData>(mutationFn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: teleconsultKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      ]),
  });
}

export const useBookConsultation = () => useTeleconsultMutation(teleconsultApi.book);
export const useUploadAttachment = () => useTeleconsultMutation(teleconsultApi.upload);
export const useRemoveAttachment = () => useTeleconsultMutation(teleconsultApi.removeAttachment);
export const useCompleteConsultation = () => useTeleconsultMutation(teleconsultApi.complete);
export const useDoctorUnavailable = () => useTeleconsultMutation(teleconsultApi.doctorUnavailable);
export const useCancelConsultation = () => useTeleconsultMutation(teleconsultApi.cancel);
export const useDiscardConsultation = () => useTeleconsultMutation(teleconsultApi.discard);
export const useRescheduleConsultation = () => useTeleconsultMutation(teleconsultApi.reschedule);
export const useRetryRefund = () => useTeleconsultMutation(teleconsultApi.retryRefund);
export const useConfirmRefund = () => useTeleconsultMutation(teleconsultApi.confirmRefund);
export const useSavePrescription = () => useTeleconsultMutation(teleconsultApi.savePrescription);
export const useUpdateTeleconsultSettings = () => useTeleconsultMutation(teleconsultApi.updateSettings);

/** Shows an uploaded document in the file viewer (fetched through a short-lived signed link). */
export function useOpenAttachment() {
  return useMutation({
    mutationFn: async (vars: { id: string; attachmentId: string }) =>
      viewFile({
        title: 'Document',
        load: linkedFile(async () => (await teleconsultApi.attachmentLink(vars)).url),
      }),
  });
}
