import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type Lead = Schemas['Lead'];
export type LeadStatus = Lead['status'];
export type LeadStep = Lead['step'];
export type LeadService = NonNullable<Lead['serviceType']>;
export type SaveLeadInput = Schemas['SaveLeadRequest'];
type ListParams = QueryOf<'/leads'>;

const leadKeys = {
  all: ['leads'] as const,
  list: (params: ListParams) => ['leads', 'list', params] as const,
};

/** The booking form saves as the visitor goes, so the hospital can help those who stop half-way. */
export const saveLead = (body: SaveLeadInput) => http.put<Schemas['LeadSaved']>('/leads/session', body);

export const useLeads = (params: ListParams) =>
  useQuery({
    queryKey: leadKeys.list(params),
    queryFn: () => http.getPage<Lead>('/leads', { params }),
    placeholderData: keepPreviousData,
    // People book while the page is open: their step moves on.
    refetchInterval: 30_000,
  });

export function useUpdateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Schemas['UpdateLeadRequest']) =>
      http.patch<Lead>(`/leads/${id}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: leadKeys.all }),
  });
}
