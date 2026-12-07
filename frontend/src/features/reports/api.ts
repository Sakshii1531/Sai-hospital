import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type ReportParams = QueryOf<'/reports/summary'>;
export type ReportSummary = Schemas['ReportSummary'];

export function useReportSummary(params: ReportParams) {
  return useQuery({
    queryKey: ['reports', 'summary', params],
    queryFn: () => http.get<ReportSummary>('/reports/summary', { params }),
    placeholderData: keepPreviousData,
  });
}
