import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from './api-client';

/**
 * Typed API calls + TanStack Query hooks for a standard REST resource
 * (GET list, GET one, POST, PATCH). Features export the hooks under their own names:
 *
 *   const doctors = createResource<Doctor, CreateDoctorRequest, UpdateDoctorRequest, DoctorParams>('/doctors');
 *   export const useDoctors = doctors.useList;
 */
export function createResource<TItem, TCreate, TUpdate, TParams extends object = Record<string, never>>(
  path: string,
) {
  const keys = {
    all: [path] as const,
    list: (params: TParams) => [path, 'list', params] as const,
    detail: (id: string) => [path, 'detail', id] as const,
  };

  const api = {
    list: (params: TParams) => http.getPage<TItem>(path, { params }),
    get: (id: string) => http.get<TItem>(`${path}/${id}`),
    create: (body: TCreate) => http.post<TItem>(path, body),
    update: ({ id, data }: { id: string; data: TUpdate }) => http.patch<TItem>(`${path}/${id}`, data),
  };

  function useList(params: TParams, options: { enabled?: boolean } = {}) {
    return useQuery({
      queryKey: keys.list(params),
      queryFn: () => api.list(params),
      placeholderData: keepPreviousData,
      ...options,
    });
  }

  function useOne(id: string | undefined) {
    return useQuery({ queryKey: keys.detail(id ?? ''), queryFn: () => api.get(id!), enabled: !!id });
  }

  function useCreate() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: api.create,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    });
  }

  function useUpdate() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: api.update,
      onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    });
  }

  return { keys, api, useList, useOne, useCreate, useUpdate };
}
