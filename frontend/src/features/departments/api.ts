import { createResource } from '@/lib/resource';
import type { Department, QueryOf, Schemas } from '@/types/api';

export const departmentsResource = createResource<
  Department,
  Schemas['CreateDepartmentRequest'],
  Schemas['UpdateDepartmentRequest'],
  QueryOf<'/departments'>
>('/departments');

export const useDepartments = departmentsResource.useList;
export const useCreateDepartment = departmentsResource.useCreate;
export const useUpdateDepartment = departmentsResource.useUpdate;

export function useDepartmentOptions() {
  const query = useDepartments({ page: 1, limit: 100, isActive: 'true' });
  return query.data?.items.map((d) => ({ value: d.id, label: d.name })) ?? [];
}
