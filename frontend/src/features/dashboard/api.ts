import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { Schemas } from '@/types/api';

export type AdminOverview = Schemas['AdminOverview'];

export const dashboardKeys = {
  all: ['dashboard'] as const,
  overview: (branchId?: string) => [...dashboardKeys.all, 'overview', branchId ?? 'all'] as const,
};

export function useAdminOverview(branchId?: string) {
  return useQuery({
    queryKey: dashboardKeys.overview(branchId),
    queryFn: () => http.get<AdminOverview>('/dashboard/overview', { params: { branchId } }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000, // the front desk keeps this open: keep the queue fresh
  });
}
