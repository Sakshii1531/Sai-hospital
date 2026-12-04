import type { AdminOverview } from '../types';
import { mockAdminOverview } from './admin.mock';

// TODO(backend): replace with `http.get<AdminOverview>('/admin/overview')` once the
// backend exposes it. The signature stays the same.
export const adminApi = {
  async getOverview(): Promise<AdminOverview> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return mockAdminOverview();
  },
};

export const adminKeys = {
  all: ['admin'] as const,
  overview: () => [...adminKeys.all, 'overview'] as const,
};
