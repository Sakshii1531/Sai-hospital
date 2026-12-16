import type { QueryKey } from '@tanstack/react-query';

import { env } from '@/config/env';
import { useAuthStore } from '@/stores/auth-store';

import { queryClient } from './query-client';

/**
 * Live updates from the API (GET /live, Server-Sent Events): when the hospital changes something of
 * the signed-in user's (a home visit's status, a new notification), the server says which data
 * changed and this refetches it at once, without a page refresh. Polling stays as the fallback.
 *
 * Read with fetch, not EventSource, so the access token goes in the Authorization header as for
 * every other call. Reconnects after a drop, waiting longer each time (up to 30 s).
 */
type InvalidateEvent = { keys: QueryKey[] };

const MAX_WAIT_MS = 30_000;

/** Applies one "invalidate" event's data: refetch every key it names. */
export function applyLiveEvent(data: string) {
  try {
    const { keys } = JSON.parse(data) as InvalidateEvent;
    for (const queryKey of keys ?? []) void queryClient.invalidateQueries({ queryKey });
  } catch {
    // Not ours: ignore.
  }
}

/** Splits a stream's text into events: `event:` and `data:` lines, a blank line ends each. */
export function parseEvents(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const blocks = buffer.split(/\r?\n\r?\n/);
  const rest = blocks.pop() ?? '';
  const events = blocks.flatMap((block) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
    return data.length ? [{ event, data: data.join('\n') }] : [];
  });
  return { events, rest };
}

/** Keeps the stream open until `signal` aborts. */
export async function runLiveUpdates(signal: AbortSignal) {
  let wait = 1_000;
  while (!signal.aborted) {
    const token = useAuthStore.getState().accessToken;
    try {
      if (!token) throw new Error('Not signed in');
      const res = await fetch(`${env.apiUrl}/live`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        credentials: 'include',
        signal,
      });
      if (!res.ok || !res.body) throw new Error(`Live updates: ${res.status}`);
      wait = 1_000; // connected: the next drop starts over
      // Missed while away: whatever these show may have changed.
      void queryClient.invalidateQueries({ queryKey: ['home-visits'] });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parsed = parseEvents(buffer + decoder.decode(value, { stream: true }));
        buffer = parsed.rest;
        for (const e of parsed.events) if (e.event === 'invalidate') applyLiveEvent(e.data);
      }
    } catch {
      if (signal.aborted) return;
    }
    // Dropped (network, server restart, expired token): try again a little later.
    await new Promise((resolve) => setTimeout(resolve, wait));
    wait = Math.min(wait * 2, MAX_WAIT_MS);
  }
}
