import { useEffect, useRef, useState } from 'react';

/**
 * New-message alerts for support chat: a count in the tab title and, where the browser allows
 * it, a system notification. Works for staff (waiting conversations) and visitors (unread replies).
 */

const supported = () => typeof window !== 'undefined' && 'Notification' in window;

export const alertPermission = (): NotificationPermission | 'unsupported' =>
  supported() ? Notification.permission : 'unsupported';

/**
 * Ask once for permission to show system notifications. Call it from a click or submit handler:
 * browsers ignore (or block) requests that don't come from a user action.
 */
export async function requestAlertPermission() {
  if (!supported() || Notification.permission !== 'default') return alertPermission();
  try {
    return await Notification.requestPermission();
  } catch {
    return alertPermission();
  }
}

/** The browser's notification permission, kept current after a request. */
export function useAlertPermission() {
  const [permission, setPermission] = useState(alertPermission);
  const request = async () => setPermission(await requestAlertPermission());
  return { permission, request };
}

// Several components may report a count; the title shows the total.
const titleCounts = new Map<string, number>();
let baseTitle: string | null = null;

function updateTitle() {
  if (typeof document === 'undefined') return;
  const current = document.title.replace(/^\(\d+\+?\)\s/, '');
  baseTitle = current;
  const total = [...titleCounts.values()].reduce((a, b) => a + b, 0);
  document.title = total > 0 ? `(${total > 99 ? '99+' : total}) ${baseTitle}` : baseTitle;
}

interface AlertOptions {
  /** Distinguishes alert sources (title total, notification grouping). */
  key: string;
  /** Unread count; undefined while still loading. */
  count: number | undefined;
  /** False while the user is already looking at the messages: no title count or notification. */
  active?: boolean;
  title: string;
  body: string;
  onClick?: () => void;
}

/**
 * Shows the unread count in the tab title and pops a system notification each time the count
 * goes up (not for what was already unread when the page loaded; the badge covers that).
 */
export function useNewMessageAlert({ key, count, active = true, title, body, onClick }: AlertOptions) {
  const previous = useRef<number | undefined>(undefined);
  const latest = useRef({ title, body, onClick });
  // Declared before the effect that reads it, so it is current when that one runs.
  useEffect(() => {
    latest.current = { title, body, onClick };
  });

  useEffect(() => {
    titleCounts.set(key, active ? (count ?? 0) : 0);
    updateTitle();
  }, [key, count, active]);

  useEffect(
    () => () => {
      titleCounts.delete(key);
      updateTitle();
    },
    [key],
  );

  useEffect(() => {
    const before = previous.current;
    previous.current = count;
    if (!active || count === undefined || before === undefined || count <= before) return;
    if (!supported() || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(latest.current.title, {
        body: latest.current.body,
        tag: `support-${key}`,
        icon: '/favicon.svg',
      });
      n.onclick = () => {
        window.focus();
        latest.current.onClick?.();
        n.close();
      };
    } catch {
      // Some mobile browsers only allow notifications from a service worker: the badge still shows.
    }
  }, [key, count, active]);
}
