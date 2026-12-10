import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useAuth } from '@/features/auth';
import { http } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import type { QueryOf, Schemas, StartChatResult, SupportConversation, SupportMessage } from '@/types/api';

export const supportKeys = {
  all: ['support'] as const,
  mine: ['support', 'mine'] as const,
  conversation: (id: string) => ['support', 'conversation', id] as const,
  messages: (id: string) => ['support', 'messages', id] as const,
  list: (params: object) => ['support', 'list', params] as const,
  unread: ['support', 'unread'] as const,
  visitorUnread: ['support', 'visitor-unread'] as const,
};

/** A website guest's chat, remembered on this device: the conversation id and its secret token. */
interface GuestChat {
  id: string;
  token: string;
}
const GUEST_KEY = 'sai-support-chat';
const loadGuest = (): GuestChat | null => {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_KEY) ?? 'null') as GuestChat | null;
    return value?.id && value.token ? value : null;
  } catch {
    return null;
  }
};

const GUEST_EVENT = 'sai-support-chat-change';
const saveGuest = (value: GuestChat | null) => {
  if (value) localStorage.setItem(GUEST_KEY, JSON.stringify(value));
  else localStorage.removeItem(GUEST_KEY);
  window.dispatchEvent(new Event(GUEST_EVENT));
};

/** This device's guest chat, kept in step across components and tabs. */
function useGuestChat() {
  const [guest, setGuest] = useState<GuestChat | null>(loadGuest);
  useEffect(() => {
    const sync = () => setGuest(loadGuest());
    window.addEventListener(GUEST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(GUEST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return guest;
}

const tokenHeader = (token?: string) => (token ? { headers: { 'X-Chat-Token': token } } : undefined);

/**
 * The visitor's side of support chat. Signed-in patients use their account; guests start with
 * their name and phone and keep a token on this device. While `open`, the thread is refreshed
 * every few seconds so staff replies appear without reloading.
 */
export function useSupportChat(open: boolean) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  const guest = useGuestChat();

  const mine = useQuery({
    queryKey: supportKeys.mine,
    queryFn: () => http.get<SupportConversation | null>('/support/conversations/mine'),
    enabled: open && isPatient,
  });
  const conversationId = isPatient ? mine.data?.id : guest?.id;
  const token = isPatient ? undefined : guest?.token;

  const messages = useQuery({
    queryKey: supportKeys.messages(conversationId ?? ''),
    queryFn: async () => {
      try {
        const list = await http.get<SupportMessage[]>(
          `/support/conversations/${conversationId}/messages`,
          tokenHeader(token),
        );
        // Reading clears the visitor's unread count: refresh the badge.
        void queryClient.invalidateQueries({ queryKey: supportKeys.visitorUnread });
        return list;
      } catch (error) {
        // A remembered guest chat that no longer exists (or isn't ours any more): start over.
        if (!isPatient && error instanceof ApiError && error.status === 404) saveGuest(null);
        throw error;
      }
    },
    enabled: open && Boolean(conversationId),
    refetchInterval: open ? 4000 : false,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  const start = useMutation({
    mutationFn: (body: Schemas['StartChatRequest']) =>
      http.post<StartChatResult>('/support/conversations', body),
    onSuccess: (result) => {
      if (result.token) {
        saveGuest({ id: result.conversation.id, token: result.token });
      } else {
        queryClient.setQueryData(supportKeys.mine, result.conversation);
      }
      queryClient.setQueryData(supportKeys.messages(result.conversation.id), result.messages);
    },
  });

  const send = useMutation({
    mutationFn: (body: string) =>
      http.post<SupportMessage>(
        `/support/conversations/${conversationId}/messages`,
        { body },
        tokenHeader(token),
      ),
    onSuccess: (message) =>
      queryClient.setQueryData<SupportMessage[]>(supportKeys.messages(conversationId ?? ''), (list = []) => [
        ...list,
        message,
      ]),
  });

  return {
    isPatient,
    conversationId,
    loading: isPatient ? mine.isPending && open : false,
    messages: messages.data ?? [],
    start,
    send,
  };
}

/**
 * The visitor's conversation (patient or guest on this device), polled so replies from staff can
 * be flagged while the chat is closed. `unreadForVisitor` is the number of replies not yet read.
 */
export function useVisitorUnread() {
  const { user } = useAuth();
  const guest = useGuestChat();
  const isPatient = user?.role === 'patient';
  const enabled = isPatient || (!user && Boolean(guest));
  const query = useQuery({
    queryKey: [...supportKeys.visitorUnread, isPatient ? 'patient' : (guest?.id ?? '')],
    queryFn: () =>
      isPatient
        ? http.get<SupportConversation | null>('/support/conversations/mine')
        : http.get<SupportConversation>(`/support/conversations/${guest!.id}`, tokenHeader(guest!.token)),
    enabled,
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  return enabled ? query.data : undefined;
}

// ── Staff ─────────────────────────────────────────────────────────────────────

export function useConversations(params: QueryOf<'/support/conversations'>) {
  return useQuery({
    queryKey: supportKeys.list(params),
    queryFn: () => http.getPage<SupportConversation>('/support/conversations', { params }),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: supportKeys.conversation(id ?? ''),
    queryFn: () => http.get<SupportConversation>(`/support/conversations/${id}`),
    enabled: Boolean(id),
  });
}

export function useThread(id: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: supportKeys.messages(id ?? ''),
    queryFn: async () => {
      const list = await http.get<SupportMessage[]>(`/support/conversations/${id}/messages`);
      // Reading clears the unread count: refresh the inbox and its counter.
      void queryClient.invalidateQueries({ queryKey: ['support', 'list'] });
      void queryClient.invalidateQueries({ queryKey: supportKeys.unread });
      return list;
    },
    enabled: Boolean(id),
    refetchInterval: 4000,
  });
}

export function useReply(id: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      http.post<SupportMessage>(`/support/conversations/${id}/messages`, { body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: supportKeys.all }),
  });
}

export function useSetConversationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupportConversation['status'] }) =>
      http.patch<SupportConversation>(`/support/conversations/${id}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: supportKeys.all }),
  });
}

/** Waiting support chats, polled for the admin console. Off for roles without the support chat. */
export function useSupportUnread(enabled = true) {
  return useQuery({
    enabled,
    queryKey: supportKeys.unread,
    queryFn: () => http.get<Schemas['SupportUnread']>('/support/unread'),
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
  });
}
