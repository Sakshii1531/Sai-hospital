import { useQuery } from '@tanstack/react-query';

import { adminApi, adminKeys } from '../api/admin.api';

export function useAdminOverview() {
  return useQuery({
    queryKey: adminKeys.overview(),
    queryFn: adminApi.getOverview,
    refetchInterval: 60_000, // live-ish dashboard
  });
}
