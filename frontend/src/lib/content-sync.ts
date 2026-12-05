import type { QueryKey } from '@tanstack/react-query';

import { queryClient } from './query-client';

/**
 * Website content edited in the admin console (FAQs, site settings) is cached by every open tab.
 * After an admin saves, this tells the other tabs of this browser to drop that cache, so a
 * website tab open next to the admin console shows the change without a reload.
 *
 * Same-origin only (BroadcastChannel); a tab never receives its own messages.
 */
type ContentMessage = { type: 'invalidate'; queryKey: QueryKey };

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sai-hospital-content');

/** Refreshes `queryKey` (and everything under it) here and in every other open tab. */
export function invalidateEverywhere(queryKey: QueryKey) {
  channel?.postMessage({ type: 'invalidate', queryKey } satisfies ContentMessage);
  return queryClient.invalidateQueries({ queryKey });
}

/** Applies what other tabs share. Returns a function that stops listening. */
export function listenForContentChanges() {
  if (!channel) return () => undefined;
  const onMessage = (event: MessageEvent<ContentMessage>) => {
    if (event.data?.type === 'invalidate')
      void queryClient.invalidateQueries({ queryKey: event.data.queryKey });
  };
  channel.addEventListener('message', onMessage);
  return () => channel.removeEventListener('message', onMessage);
}
