import { http } from '@/lib/api-client';
import type { paths } from '@/types/api.generated';
import type { User } from '@/types/api';

export type ListUsersParams = NonNullable<paths['/users']['get']['parameters']['query']>;

export const usersApi = {
  getMe: () => http.get<User>('/users/me'),
  list: (params: ListUsersParams) => http.getPage<User>('/users', { params }),
  getById: (id: string) => http.get<User>(`/users/${id}`),
};
