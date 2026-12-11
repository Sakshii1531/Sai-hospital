import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { AdminRole, PermissionCatalogue, QueryOf, Schemas, User } from '@/types/api';

export type ListStaffParams = QueryOf<'/staff'>;

/** Roles & permissions, and the staff accounts that have them (admin panel → Administration). */
export const accessKeys = {
  all: ['access'] as const,
  catalogue: () => [...accessKeys.all, 'catalogue'] as const,
  roles: () => [...accessKeys.all, 'roles'] as const,
  staff: (params?: ListStaffParams) => [...accessKeys.all, 'staff', params ?? {}] as const,
};

export const accessApi = {
  catalogue: () => http.get<PermissionCatalogue>('/roles/permissions'),
  roles: () => http.get<AdminRole[]>('/roles'),
  createRole: (data: Schemas['CreateRoleRequest']) => http.post<AdminRole>('/roles', data),
  updateRole: ({ id, data }: { id: string; data: Schemas['UpdateRoleRequest'] }) =>
    http.patch<AdminRole>(`/roles/${id}`, data),
  deleteRole: (id: string) => http.delete(`/roles/${id}`),
  staff: (params: ListStaffParams) => http.getPage<User>('/staff', { params }),
  createStaff: (data: Schemas['CreateStaffRequest']) => http.post<User>('/staff', data),
  updateStaff: ({ id, data }: { id: string; data: Schemas['UpdateStaffRequest'] }) =>
    http.patch<User>(`/staff/${id}`, data),
  setStaffPassword: ({ id, password }: { id: string; password: string }) =>
    http.post<void>(`/staff/${id}/password`, { password }),
};

export function usePermissionCatalogue() {
  return useQuery({ queryKey: accessKeys.catalogue(), queryFn: accessApi.catalogue, staleTime: Infinity });
}

export function useRoles() {
  return useQuery({ queryKey: accessKeys.roles(), queryFn: accessApi.roles });
}

export function useStaff(params: ListStaffParams) {
  return useQuery({
    queryKey: accessKeys.staff(params),
    queryFn: () => accessApi.staff(params),
    placeholderData: keepPreviousData,
  });
}

/** Any change can move counts between roles and staff, so both lists refresh. */
function useAccessMutation<TVariables, TData>(mutationFn: (variables: TVariables) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accessKeys.all }),
  });
}

export const useCreateRole = () => useAccessMutation(accessApi.createRole);
export const useUpdateRole = () => useAccessMutation(accessApi.updateRole);
export const useDeleteRole = () => useAccessMutation(accessApi.deleteRole);
export const useCreateStaff = () => useAccessMutation(accessApi.createStaff);
export const useUpdateStaff = () => useAccessMutation(accessApi.updateStaff);
export const useSetStaffPassword = () => useAccessMutation(accessApi.setStaffPassword);

/** Active staff accounts as select options (e.g. to link a doctor to the account they sign in with). */
export function useStaffOptions() {
  const staff = useStaff({ page: 1, limit: 100 });
  return (staff.data?.items ?? [])
    .filter((u) => u.isActive)
    .map((u) => ({ value: u.id, label: `${u.name} · ${u.email ?? ''}` }));
}
