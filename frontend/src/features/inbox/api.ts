import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import type { QueryOf, Schemas } from '@/types/api';

export type InboxMessage = Schemas['InboxMessage'];

const keys = {
  all: ['inbox'] as const,
  list: (params: QueryOf<'/inbox'>) => ['inbox', 'list', params] as const,
  unread: ['inbox', 'unread'] as const,
};

export const useInbox = (params: QueryOf<'/inbox'>, enabled = true) =>
  useQuery({
    queryKey: keys.list(params),
    queryFn: () => http.getPage<InboxMessage>('/inbox', { params }),
    placeholderData: keepPreviousData,
    enabled,
  });

/** Polled: new messages show up within a minute without a reload. */
export const useUnreadCount = () =>
  useQuery({
    queryKey: keys.unread,
    queryFn: () => http.get<Schemas['InboxUnreadCount']>('/inbox/unread-count'),
    refetchInterval: 60_000,
    select: (d) => d.unread,
  });

function useInboxMutation<T>(fn: (v: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

export const useMarkRead = () => useInboxMutation((id: string) => http.post(`/inbox/${id}/read`));
export const useMarkAllRead = () => useInboxMutation(() => http.post('/inbox/read-all'));

/** Admin: one message with whom it went to, for the notification log. */
export type InboxDelivery = Schemas['InboxDelivery'];
export type DeliveriesQuery = QueryOf<'/inbox/deliveries'>;

export const useDeliveries = (params: DeliveriesQuery) =>
  useQuery({
    queryKey: [...keys.all, 'deliveries', params],
    queryFn: () => http.getPage<InboxDelivery>('/inbox/deliveries', { params }),
    placeholderData: keepPreviousData,
  });

/** Admin: send a message's failed channels again. */
export const useRetryDelivery = () => useInboxMutation((id: string) => http.post(`/inbox/${id}/retry`));
