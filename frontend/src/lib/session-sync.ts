import { useAuthStore, type Session } from '@/stores/auth-store';

import { clearBookingDraft } from './booking-draft';
import { activePanel, type Panel } from './panel';
import { queryClient } from './query-client';

/**
 * Keeps the open tabs of one panel on the same account. The website with the patient app, and the
 * admin panel, each have one sign-in per browser (a refresh-token cookie each), but every tab holds
 * its own in-memory session, so without this a tab could keep showing an account that was signed
 * out or replaced in another tab. Tabs of the other panel ignore the message.
 *
 * Same-origin only (BroadcastChannel); a tab never receives its own messages.
 */
type SessionMessage = { panel: Panel } & (({ type: 'session' } & Session) | { type: 'signed-out' });

const CHANNEL = 'sai-hospital-auth';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);

/** Tell other tabs about a new or renewed session (sign-in, register, password change, refresh). */
export function shareSession(session: Session, panel = activePanel()) {
  channel?.postMessage({
    type: 'session',
    panel,
    accessToken: session.accessToken,
    user: session.user,
    access: session.access,
  } satisfies SessionMessage);
}

export function shareSignOut(panel = activePanel()) {
  channel?.postMessage({ type: 'signed-out', panel } satisfies SessionMessage);
}

/** Applies what other tabs share. Returns a function that stops listening. */
export function listenForSessionChanges() {
  if (!channel) return () => undefined;
  const onMessage = (event: MessageEvent<SessionMessage>) => {
    const message = event.data;
    if (message.panel !== activePanel()) return;
    const store = useAuthStore.getState();
    if (message.type === 'session') {
      // A different person: drop everything cached for the previous one.
      if (store.user && store.user.id !== message.user.id) queryClient.clear();
      store.setSession({ accessToken: message.accessToken, user: message.user, access: message.access });
    } else if (store.status !== 'unauthenticated') {
      store.clearSession();
      queryClient.clear();
      clearBookingDraft();
    }
  };
  channel.addEventListener('message', onMessage);
  return () => channel.removeEventListener('message', onMessage);
}
