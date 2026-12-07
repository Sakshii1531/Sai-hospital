import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { Appointment, QueryOf, Schemas } from '@/types/api';

type ListParams = QueryOf<'/appointments'>;
type MineParams = QueryOf<'/appointments/mine'>;
type AvailabilityParams = { doctorId: string; date: string };

export const appointmentKeys = {
  all: ['appointments'] as const,
  list: (params: ListParams) => [...appointmentKeys.all, 'list', params] as const,
  mine: (params: MineParams) => [...appointmentKeys.all, 'mine', params] as const,
  availability: (params: AvailabilityParams) => [...appointmentKeys.all, 'availability', params] as const,
};

export const appointmentsApi = {
  list: (params: ListParams) => http.getPage<Appointment>('/appointments', { params }),
  mine: (params: MineParams) => http.getPage<Appointment>('/appointments/mine', { params }),
  availability: (params: AvailabilityParams) =>
    http.get<Schemas['Availability']>('/appointments/availability', { params }),
  book: (body: Schemas['BookAppointmentRequest']) => http.post<Appointment>('/appointments', body),
  cancel: ({ id, reason }: { id: string; reason?: string }) =>
    http.post<Appointment>(`/appointments/${id}/cancel`, { reason }),
  reschedule: ({ id, ...body }: { id: string } & Schemas['RescheduleAppointmentRequest']) =>
    http.post<Appointment>(`/appointments/${id}/reschedule`, body),
  setStatus: ({ id, ...body }: { id: string } & Schemas['UpdateAppointmentStatusRequest']) =>
    http.patch<Appointment>(`/appointments/${id}/status`, body),
};

/** Admin: all appointments, filtered. */
export function useAppointments(params: ListParams) {
  return useQuery({
    queryKey: appointmentKeys.list(params),
    queryFn: () => appointmentsApi.list(params),
    placeholderData: keepPreviousData,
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
  const { doctorId, date } = params;
  return useQuery({
    queryKey: appointmentKeys.availability({ doctorId: doctorId ?? '', date: date ?? '' }),
    queryFn: () => appointmentsApi.availability({ doctorId: doctorId!, date: date! }),
    enabled: Boolean(doctorId && date),
    staleTime: 15_000, // slots are taken by other patients: keep this fresh
  });
}

/** Any change to an appointment can change lists, slots and the dashboard. */
function useAppointmentMutation<TVars>(mutationFn: (vars: TVars) => Promise<Appointment>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: appointmentKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  });
}

export const useBookAppointment = () => useAppointmentMutation(appointmentsApi.book);
export const useCancelAppointment = () => useAppointmentMutation(appointmentsApi.cancel);
export const useRescheduleAppointment = () => useAppointmentMutation(appointmentsApi.reschedule);
export const useSetAppointmentStatus = () => useAppointmentMutation(appointmentsApi.setStatus);
