import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { patientApi } from '../api/patient.api';
import { patientKeys } from '../api/query-keys';

export function usePatientOverview() {
  return useQuery({ queryKey: patientKeys.overview(), queryFn: patientApi.getOverview });
}

export function useDepartments() {
  return useQuery({
    queryKey: patientKeys.departments(),
    queryFn: patientApi.getDepartments,
    staleTime: Infinity,
  });
}

export function useDoctors(department: string | null) {
  return useQuery({
    queryKey: patientKeys.doctors(department ?? ''),
    queryFn: () => patientApi.getDoctors(department!),
    enabled: !!department,
  });
}

export function useSlots(doctorId: string | null, day: string | null) {
  return useQuery({
    queryKey: patientKeys.slots(doctorId ?? '', day ?? ''),
    queryFn: () => patientApi.getSlots(doctorId!, day!),
    enabled: !!doctorId && !!day,
  });
}

export function useBookAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: patientApi.bookAppointment,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: patientKeys.overview() }),
  });
}
