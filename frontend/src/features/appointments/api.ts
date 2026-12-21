import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { apiFile, viewFile } from '@/lib/file-viewer';
import type {
  Appointment,
  AppointmentQuote,
  MissedAppointments,
  QueryOf,
  QueueBoard,
  QueueStatus,
  Schemas,
  Visit,
  VisitHistory,
} from '@/types/api';

type ListParams = QueryOf<'/appointments'>;
type MineParams = QueryOf<'/appointments/mine'>;
type AvailabilityParams = { doctorId: string; date: string; noticeMinutes?: number };

export const appointmentKeys = {
  all: ['appointments'] as const,
  list: (params: ListParams) => [...appointmentKeys.all, 'list', params] as const,
  mine: (params: MineParams) => [...appointmentKeys.all, 'mine', params] as const,
  one: (id: string) => [...appointmentKeys.all, 'one', id] as const,
  visit: (id: string) => [...appointmentKeys.all, 'visit', id] as const,
  history: (id: string) => [...appointmentKeys.all, 'history', id] as const,
  availability: (params: AvailabilityParams) => [...appointmentKeys.all, 'availability', params] as const,
  quote: (params: QuoteParams | undefined) => [...appointmentKeys.all, 'quote', params] as const,
  queue: (id: string) => [...appointmentKeys.all, 'queue', id] as const,
  board: (params: BoardParams) => [...appointmentKeys.all, 'board', params] as const,
  missed: (params: MissedParams) => [...appointmentKeys.all, 'missed', params] as const,
  myDay: (date?: string, doctorId?: string) =>
    [...appointmentKeys.all, 'my-day', date ?? 'today', ...(doctorId ? [doctorId] : [])] as const,
};

type QuoteParams = QueryOf<'/appointments/quote'>;

type MissedParams = QueryOf<'/appointments/missed'>;

type BoardParams = QueryOf<'/appointments/queue'>;

export const appointmentsApi = {
  list: (params: ListParams) => http.getPage<Appointment>('/appointments', { params }),
  mine: (params: MineParams) => http.getPage<Appointment>('/appointments/mine', { params }),
  get: (id: string) => http.get<Appointment>(`/appointments/${id}`),
  availability: (params: AvailabilityParams) =>
    http.get<Schemas['Availability']>('/appointments/availability', { params }),
  quote: (params: QuoteParams) => http.get<AppointmentQuote>('/appointments/quote', { params }),
  book: (body: Schemas['BookAppointmentRequest']) => http.post<Appointment>('/appointments', body),
  cancel: ({ id, reason }: { id: string; reason?: string }) =>
    http.post<Appointment>(`/appointments/${id}/cancel`, { reason }),
  reschedule: ({ id, ...body }: { id: string } & Schemas['RescheduleAppointmentRequest']) =>
    http.post<Appointment>(`/appointments/${id}/reschedule`, body),
  queue: (id: string) => http.get<QueueStatus>(`/appointments/${id}/queue`),
  board: (params: BoardParams) => http.get<QueueBoard>('/appointments/queue', { params }),
  myDay: (date?: string, doctorId?: string) =>
    http.get<Schemas['MyDay']>('/appointments/my-day', { params: { date, doctorId } }),
  callIn: ({ id }: { id: string }) => http.post<Appointment>(`/appointments/${id}/call`),
  missed: (params: MissedParams) => http.get<MissedAppointments>('/appointments/missed', { params }),
  followUp: ({ id }: { id: string }) => http.post<Appointment>(`/appointments/${id}/follow-up`),
  reopen: ({ id }: { id: string }) => http.post<Appointment>(`/appointments/${id}/reopen`),
  visit: (id: string) => http.get<Visit>(`/visits/${id}`),
  history: (id: string) => http.get<VisitHistory>(`/visits/${id}/history`),
  historyReportLink: ({ id, orderId, reportId }: { id: string; orderId: string; reportId: string }) =>
    http.get<Schemas['ReportLink']>(`/visits/${id}/history/reports/${orderId}/${reportId}/link`),
  finishVisit: ({ id, ...body }: { id: string } & Schemas['FinishVisitRequest']) =>
    http.post<Visit>(`/visits/${id}/finish`, body),
  updateVisit: ({ id, ...body }: { id: string } & Schemas['UpdateVisitRequest']) =>
    http.patch<Visit>(`/visits/${id}`, body),
  downloadPrescription: (id: string) => downloadFile(`/visits/${id}/prescription.pdf`, 'prescription.pdf'),
  /** Opens the prescription PDF in a new tab, to read. */
  viewPrescription: (id: string) =>
    viewFile({
      title: 'Prescription',
      fileName: 'prescription.pdf',
      load: apiFile(`/visits/${id}/prescription.pdf`),
    }),
  setStatus: ({ id, ...body }: { id: string } & Schemas['UpdateAppointmentStatusRequest']) =>
    http.patch<Appointment>(`/appointments/${id}/status`, body),
};

/** Admin: all appointments, filtered. */
export function useAppointments(params: ListParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: appointmentKeys.list(params),
    queryFn: () => appointmentsApi.list(params),
    placeholderData: keepPreviousData,
    ...options,
  });
}

/** Patient: own appointments. */
export function useMyAppointments(params: MineParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: appointmentKeys.mine(params),
    queryFn: () => appointmentsApi.mine(params),
    placeholderData: keepPreviousData,
    ...options,
  });
}

export function useAvailability(params: Partial<AvailabilityParams>) {
  const { doctorId, date, noticeMinutes } = params;
  return useQuery({
    queryKey: appointmentKeys.availability({ doctorId: doctorId ?? '', date: date ?? '', noticeMinutes }),
    queryFn: () => appointmentsApi.availability({ doctorId: doctorId!, date: date!, noticeMinutes }),
    enabled: Boolean(doctorId && date),
    staleTime: 15_000, // slots are taken by other patients: keep this fresh
    refetchInterval: 60_000, // and close as their time comes
  });
}

/** Patient: their place in today's queue, refreshed every 30 seconds while the page is open. */
export function useQueueStatus(id: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: appointmentKeys.queue(id),
    queryFn: () => appointmentsApi.queue(id),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

/** Admin: a doctor's live queue, refreshed every 15 seconds. */
export function useQueueBoard(params: Partial<BoardParams>) {
  return useQuery({
    queryKey: appointmentKeys.board({ doctorId: params.doctorId ?? '', date: params.date }),
    queryFn: () => appointmentsApi.board(params as BoardParams),
    enabled: Boolean(params.doctorId),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
}

/**
 * A doctor's account: their own patients of a day (today without `date`), refreshed every 15
 * seconds. `doctor` is null for every other account, which is then not asked about again.
 */
export function useMyDay(
  date?: string,
  { enabled = true, doctorId }: { enabled?: boolean; doctorId?: string } = {},
) {
  return useQuery({
    queryKey: appointmentKeys.myDay(date, doctorId),
    queryFn: () => appointmentsApi.myDay(date, doctorId),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data && !query.state.data.doctor ? false : 15_000),
    refetchIntervalInBackground: true,
  });
}

/**
 * Admin: patients who missed their slot and can still come in (within the validity days), to
 * call. Refreshed every minute, also in the background, so the sidebar badge and alert stay current.
 */
export function useMissedAppointments(params: MissedParams = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: appointmentKeys.missed(params),
    queryFn: () => appointmentsApi.missed(params),
    enabled,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
}

/** One appointment (the patient's own, or any for admins). */
export function useAppointment(id: string) {
  return useQuery({ queryKey: appointmentKeys.one(id), queryFn: () => appointmentsApi.get(id) });
}

/** A hospital visit with its prescription (the patient's own; its doctor; staff). */
export function useVisit(id: string, { enabled = true } = {}) {
  return useQuery({ queryKey: appointmentKeys.visit(id), queryFn: () => appointmentsApi.visit(id), enabled });
}

/** The visit's doctor: the patient's earlier visits and lab reports. */
export function useVisitHistory(id: string) {
  return useQuery({
    queryKey: appointmentKeys.history(id),
    queryFn: () => appointmentsApi.history(id),
    staleTime: 60_000,
  });
}

/** Any change to an appointment can change lists, slots and the dashboard. */
function useAppointmentMutation<TVars, TData = Appointment>(mutationFn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        // Combined bookings show the same visits; a cancelled one can give money back.
        ...[appointmentKeys.all, ['bookings'], ['dashboard'], ['payments', 'mine']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ]),
  });
}

export const useBookAppointment = () => useAppointmentMutation(appointmentsApi.book);
export const useCancelAppointment = () => useAppointmentMutation(appointmentsApi.cancel);
export const useRescheduleAppointment = () => useAppointmentMutation(appointmentsApi.reschedule);
export const useSetAppointmentStatus = () => useAppointmentMutation(appointmentsApi.setStatus);
export const useCallIn = () => useAppointmentMutation(appointmentsApi.callIn);
export const useReopen = () => useAppointmentMutation(appointmentsApi.reopen);
export const useFinishVisit = () => useAppointmentMutation(appointmentsApi.finishVisit);
export const useUpdateVisit = () => useAppointmentMutation(appointmentsApi.updateVisit);
export const useFollowUp = () => useAppointmentMutation(appointmentsApi.followUp);
