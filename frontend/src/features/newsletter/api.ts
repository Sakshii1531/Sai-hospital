import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type Subscriber = Schemas['NewsletterSubscriber'];

const keys = {
  all: ['newsletter'] as const,
  list: (params: object) => ['newsletter', 'list', params] as const,
};

/** Website footer: sign up for the newsletter. */
export function useSubscribe() {
  return useMutation({
    mutationFn: (email: string) =>
      http.post<Schemas['SubscribeResult']>('/newsletter/subscribers', { email }),
  });
}

/** Admin: everyone who signed up, newest first. */
export function useSubscribers(params: QueryOf<'/newsletter/subscribers'>) {
  return useQuery({
    queryKey: keys.list(params),
    queryFn: () => http.getPage<Subscriber>('/newsletter/subscribers', { params }),
    placeholderData: keepPreviousData,
  });
}

export function useRemoveSubscriber() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => http.delete(`/newsletter/subscribers/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}
