import { useAuthStore } from '@/stores/auth-store';
import type { User } from '@/types/api';

import { queryClient } from './query-client';

/**
 * Keeps every open tab of the app on the same account. The website, the patient app and the admin
 * console share one sign-in per browser (one refresh-token cookie), but each tab holds its own
 * in-memory session, so without this a tab could keep showing an account that was signed out or
 * replaced in another tab.
 *
 * Same-origin only (BroadcastChannel); a tab never receives its own messages.
 */
type SessionMessage = { type: 'session'; accessToken: string; user: User } | { type: 'signed-out' };

const CHANNEL = 'sai-hospital-auth';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);

/** Tell other tabs about a new or renewed session (sign-in, register, password change, refresh). */
export function shareSession(session: { accessToken: string; user: User }) {
  channel?.postMessage({
    type: 'session',
    accessToken: session.accessToken,
    user: session.user,
  } satisfies SessionMessage);
}

export function shareSignOut() {
  channel?.postMessage({ type: 'signed-out' } satisfies SessionMessage);
}

/** Applies what other tabs share. Returns a function that stops listening. */
export function listenForSessionChanges() {
  if (!channel) return () => undefined;
  const onMessage = (event: MessageEvent<SessionMessage>) => {
    const message = event.data;
    const store = useAuthStore.getState();
    if (message.type === 'session') {
      // A different person: drop everything cached for the previous one.
      if (store.user && store.user.id !== message.user.id) queryClient.clear();
      store.setSession({ accessToken: message.accessToken, user: message.user });
    } else if (store.status !== 'unauthenticated') {
      store.clearSession();
      queryClient.clear();
    }
  };
  channel.addEventListener('message', onMessage);
  return () => channel.removeEventListener('message', onMessage);
}
