import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { usersKeys } from '../api/query-keys';
import { usersApi, type ListUsersParams } from '../api/users.api';

export function useCurrentUser() {
  return useQuery({ queryKey: usersKeys.me(), queryFn: usersApi.getMe });
}

/** One patient's account, for staff who may look patients up. */
export function useUser(id: string, options: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: usersKeys.detail(id), queryFn: () => usersApi.getById(id), ...options });
}

export function useUsers(params: ListUsersParams) {
  return useQuery({
    queryKey: usersKeys.list(params),
    queryFn: () => usersApi.list(params),
    placeholderData: keepPreviousData, // keep the table while the next page loads
  });
}
