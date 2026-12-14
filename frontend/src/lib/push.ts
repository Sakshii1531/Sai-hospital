import type { Schemas } from '@/types/api';

import { http } from './api-client';
import { activePanel } from './panel';
import { isIOS, isStandalone } from './pwa';

/**
 * Notifications on this device, also while the site is closed (Web Push: free, from the browser
 * maker). Each panel keeps its own choice, so the website and the admin panel can differ.
 */

/** 'home_screen': iPhones allow notifications only for sites added to the Home Screen. */
export type PushSupport = 'ok' | 'home_screen' | 'unsupported';

export function pushSupport(): PushSupport {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
  return isIOS() && !isStandalone() ? 'home_screen' : 'unsupported';
}

/** Who switched notifications on here. Kept after signing out, so their next sign-in resumes them. */
const chosenBy = {
  key: () => `sai-push-${activePanel()}`,
  get() {
    try {
      return localStorage.getItem(this.key());
    } catch {
      return null;
    }
  },
  set(userId: string | null) {
    try {
      if (userId) localStorage.setItem(this.key(), userId);
      else localStorage.removeItem(this.key());
    } catch {
      // Storage blocked: works until the browser is closed, then it is asked again.
    }
  },
};

export const isPushOn = (userId: string) =>
  pushSupport() === 'ok' && Notification.permission === 'granted' && chosenBy.get() === userId;

export const pushConfig = () => http.get<Schemas['PushConfig']>('/inbox/push');

function keyBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

const sameKey = (used: ArrayBuffer | null, wanted: Uint8Array) => {
  const bytes = used && new Uint8Array(used);
  return bytes?.length === wanted.length && bytes.every((b, i) => b === wanted[i]);
};

async function worker() {
  if (!(await navigator.serviceWorker.getRegistration('/')))
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  return navigator.serviceWorker.ready;
}

/** A browser can wait on its push service without end (a network that blocks it): say so instead. */
const CONNECT_LIMIT_MS = 45_000;

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('The push service did not answer')), ms),
    ),
  ]);
}

/** Registers this browser with the browser maker's push service, and the result with our server. */
async function connect(publicKey: string) {
  const { pushManager } = await worker();
  const key = keyBytes(publicKey);
  let subscription = await pushManager.getSubscription();
  // Made for another server key: nothing we send would arrive.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  await http.post('/inbox/push/subscribe', { endpoint, keys: { p256dh: keys?.p256dh, auth: keys?.auth } });
}

/** Tells our server to stop. The browser's registration stays: the other panel may be using it. */
async function disconnect(timeout?: number) {
  const registration = await navigator.serviceWorker.getRegistration('/');
  const endpoint = (await registration?.pushManager.getSubscription())?.endpoint;
  if (endpoint) await http.post('/inbox/push/unsubscribe', { endpoint }, { timeout });
}

/** From a click (browsers ask only then). Resolves to what the person answered. */
export async function enablePush(userId: string, publicKey: string): Promise<NotificationPermission> {
  const answer = await Notification.requestPermission();
  if (answer === 'granted') {
    await within(CONNECT_LIMIT_MS, connect(publicKey));
    chosenBy.set(userId);
  }
  return answer;
}

export async function disablePush() {
  await disconnect();
  chosenBy.set(null);
}

/** When someone is signed in: keeps this device's registration current, and theirs alone. */
export async function resumePush(userId: string) {
  const chosen = chosenBy.get();
  if (!chosen || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  if (chosen !== userId) {
    // Someone else's session ended without signing out: their messages must not show here.
    await disconnect();
    chosenBy.set(null);
    return;
  }
  const { publicKey } = await pushConfig();
  if (publicKey) await connect(publicKey);
}

/** Before signing out. Never holds it up for long, and never stops it. */
export async function stopPush() {
  if (!chosenBy.get() || pushSupport() !== 'ok') return;
  await disconnect(3_000).catch(() => {});
}
