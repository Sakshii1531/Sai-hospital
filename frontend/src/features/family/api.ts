import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { Schemas } from '@/types/api';

export type FamilyMember = Schemas['FamilyMember'];

export const familyKeys = { all: ['family'] as const };

export const familyApi = {
  list: () => http.get<FamilyMember[]>('/family'),
  create: (body: Schemas['CreateFamilyMemberRequest']) => http.post<FamilyMember>('/family', body),
  update: ({ id, ...body }: { id: string } & Schemas['UpdateFamilyMemberRequest']) =>
    http.patch<FamilyMember>(`/family/${id}`, body),
  remove: (id: string) => http.delete(`/family/${id}`),
};

/** The signed-in patient's family members. */
export function useFamily({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: familyKeys.all, queryFn: familyApi.list, enabled });
}

function useFamilyMutation<TVars, TResult>(mutationFn: (vars: TVars) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: familyKeys.all }),
  });
}

export const useCreateFamilyMember = () => useFamilyMutation(familyApi.create);
export const useUpdateFamilyMember = () => useFamilyMutation(familyApi.update);
export const useDeleteFamilyMember = () => useFamilyMutation(familyApi.remove);
