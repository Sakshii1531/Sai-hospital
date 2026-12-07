import { useSyncExternalStore } from 'react';

import { useNewMessageAlert } from './alerts';
import { useVisitorUnread } from './api';

/**
 * Unread replies from support while the chat is closed: alerts the visitor (tab title and a
 * system notification) and returns the count for the chat button's badge.
 */
export function useReplyAlert(chatOpen: boolean, openChat: () => void) {
  const conversation = useVisitorUnread();
  const count = chatOpen ? 0 : (conversation?.unreadForVisitor ?? 0);
  useNewMessageAlert({
    key: 'visitor',
    count: conversation ? conversation.unreadForVisitor : undefined,
    active: !chatOpen,
    title: 'New reply from support',
    body: conversation?.lastSender === 'support' ? conversation.lastMessage : 'You have a new message.',
    onClick: openChat,
  });
  return count;
}

/**
 * Whether the mobile app's Profile page has the chat open: the background reply alerts (see
 * useSupportReplyAlerts) stay quiet then, since the visitor is reading the conversation.
 */
let rowsChatOpen = false;
const rowsChatListeners = new Set<() => void>();
export function setRowsChatOpen(open: boolean) {
  if (rowsChatOpen === open) return;
  rowsChatOpen = open;
  rowsChatListeners.forEach((l) => l());
}
const useRowsChatOpen = () =>
  useSyncExternalStore(
    (onChange) => {
      rowsChatListeners.add(onChange);
      return () => rowsChatListeners.delete(onChange);
    },
    () => rowsChatOpen,
    () => false,
  );

/**
 * Mobile app (no header chat button): alerts the visitor to support replies (tab title and a
 * system notification) and returns the unread count for a badge. `openChat` runs when the
 * notification is tapped.
 */
export function useSupportReplyAlerts(openChat: () => void) {
  return useReplyAlert(useRowsChatOpen(), openChat);
}
