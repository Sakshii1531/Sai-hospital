import { useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { createResource } from '@/lib/resource';
import type { DiagnosticTest, QueryOf, Schemas } from '@/types/api';

export const diagnosticsResource = createResource<
  DiagnosticTest,
  Schemas['CreateDiagnosticTestRequest'],
  Schemas['UpdateDiagnosticTestRequest'],
  QueryOf<'/diagnostics/tests'>
>('/diagnostics/tests');

export const useDiagnosticTests = diagnosticsResource.useList;
export const useCreateDiagnosticTest = diagnosticsResource.useCreate;
export const useUpdateDiagnosticTest = diagnosticsResource.useUpdate;

/** Categories in use (Pathology, Radiology, …). Free text, so new ones appear automatically. */
export function useDiagnosticCategories() {
  return useQuery({
    queryKey: [...diagnosticsResource.keys.all, 'categories'],
    queryFn: () => http.get<string[]>('/diagnostics/tests/categories'),
    staleTime: 5 * 60_000,
  });
}
