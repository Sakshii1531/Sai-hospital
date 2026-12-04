import { createResource } from '@/lib/resource';
import type { Branch, QueryOf, Schemas } from '@/types/api';

export const branchesResource = createResource<
  Branch,
  Schemas['CreateBranchRequest'],
  Schemas['UpdateBranchRequest'],
  QueryOf<'/branches'>
>('/branches');

export const useBranches = branchesResource.useList;
export const useCreateBranch = branchesResource.useCreate;
export const useUpdateBranch = branchesResource.useUpdate;

/** Active branches as select options (for doctor forms, filters, booking). */
export function useBranchOptions() {
  const query = useBranches({ page: 1, limit: 100, isActive: 'true' });
  return query.data?.items.map((b) => ({ value: b.id, label: b.name })) ?? [];
}
