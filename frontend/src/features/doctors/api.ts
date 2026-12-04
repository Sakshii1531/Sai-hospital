import { useMutation, useQueryClient } from '@tanstack/react-query';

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
