import { sendNotification, WebPushError } from 'web-push';

import { env } from '../config/env.js';

/**
 * Notifications on phones and computers through the browser (Web Push). The browser makers' push
 * services are free and need no account, only a key pair of our own (VAPID_* in the environment).
 * The content is encrypted for the one browser it is for.
 */

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushContent {
  title: string;
  body: string;
  /** The page a tap opens, e.g. "/my-appointments/<id>". */
  link?: string;
  /** A newer notification with the same tag replaces the older one. */
  tag?: string;
}

export const isPushConfigured = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

/**
 * The browser makers' push services. The address comes from the visitor's browser and this server
 * calls it, so nothing else is accepted: it could otherwise be pointed at internal machines.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet...
  /\.push\.services\.mozilla\.com$/, // Firefox
  /\.notify\.windows\.com$/, // Edge on Windows
  /\.push\.apple\.com$/, // Safari
];
export function isPushService(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

/** Keeps the message for a day if the phone is off. */
const TTL_SECONDS = 24 * 3600;

/** Sends to one browser. `gone`: it unsubscribed or was reset, so forget it. Throws on other failures. */
export async function sendPush(target: PushTarget, content: PushContent): Promise<'sent' | 'gone'> {
  try {
    await sendNotification(target, JSON.stringify(content), {
      TTL: TTL_SECONDS,
      urgency: 'high',
      timeout: 10_000,
      vapidDetails: {
        subject: env.VAPID_SUBJECT,
        publicKey: env.VAPID_PUBLIC_KEY!,
        privateKey: env.VAPID_PRIVATE_KEY!,
      },
    });
    return 'sent';
  } catch (err) {
    if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) return 'gone';
    throw err;
  }
}
