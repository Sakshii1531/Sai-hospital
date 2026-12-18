import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { createResource } from '@/lib/resource';
import type { Doctor, QueryOf, Schemas } from '@/types/api';

export const doctorsResource = createResource<
  Doctor,
  Schemas['CreateDoctorRequest'],
  Schemas['UpdateDoctorRequest'],
  QueryOf<'/doctors'>
>('/doctors');

export const useDoctors = doctorsResource.useList;
export const useDoctor = doctorsResource.useOne;
export const useCreateDoctor = doctorsResource.useCreate;
export const useUpdateDoctor = doctorsResource.useUpdate;

/** Active doctors (optionally of one branch) as select options. */
export function useDoctorOptions(branchId?: string) {
  const query = useDoctors({ page: 1, limit: 100, isActive: 'true', branchId });
  return query.data?.items.map((d) => ({ value: d.id, label: `${d.name} · ${d.department.name}` })) ?? [];
}

/** Largest photo the server accepts. The uploaded photo is the cropped 512px JPEG, far below this. */
export const PHOTO_MAX_MB = 2;
/** Largest original the admin may pick (it is cropped in the browser before upload). */
export const PHOTO_SOURCE_MAX_MB = 10;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Upload or replace (file) or remove (null) a doctor's photo. */
export function useSetDoctorPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File | null }) => {
      if (!file) return http.delete<Doctor>(`/doctors/${id}/photo`);
      const form = new FormData();
      form.append('photo', file);
      return http.put<Doctor>(`/doctors/${id}/photo`, form);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: doctorsResource.keys.all }),
  });
}

// Patients' ratings of their visits: for the hospital only, never published.
const ratingKeys = {
  all: ['appointments', 'ratings'] as const,
  of: (doctorId: string) => ['appointments', 'ratings', doctorId] as const,
};

/** Every rated doctor's average stars and count, by doctor id. */
export function useDoctorRatingsSummary({ enabled = true } = {}) {
  return useQuery({
    queryKey: ratingKeys.all,
    queryFn: () => http.get<Schemas['DoctorRatingsSummary']>('/appointments/ratings'),
    enabled,
    select: (data) => new Map(data.doctors.map((d) => [d.doctorId, d])),
  });
}

/** One doctor's average and newest ratings, with the patients' comments. */
export function useDoctorRatings(doctorId: string | undefined) {
  return useQuery({
    queryKey: ratingKeys.of(doctorId ?? ''),
    queryFn: () =>
      http.get<Schemas['DoctorRatings']>(`/appointments/ratings/${doctorId}`, { params: { limit: 50 } }),
    enabled: Boolean(doctorId),
  });
}
