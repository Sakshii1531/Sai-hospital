import { useSyncExternalStore } from 'react';

/**
 * Progressive Web App runtime: the "Install app" prompt, the service worker (offline support and
 * updates) and the online/offline state. One small store shared by every component.
 *
 * Imported once from main.tsx, so `beforeinstallprompt` (fired early by Chrome/Edge on Android
 * and desktop) is caught even before React renders.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** The browser offered installation (Android / desktop Chromium). */
  canPrompt: boolean;
  /** iOS Safari: no prompt API; the user adds it from the Share menu. */
  iosManual: boolean;
  /** Already running as the installed app. */
  installed: boolean;
  /** A new version was downloaded and waits for a reload. */
  updateReady: boolean;
  online: boolean;
}

const isBrowser = typeof window !== 'undefined';

export const isStandalone = () =>
  isBrowser &&
  ((typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone));

export const isIOS = () =>
  isBrowser &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    // iPadOS 13+ reports itself as a Mac with touch.
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;

let state: PwaState = {
  canPrompt: false,
  iosManual: isIOS() && !isStandalone(),
  installed: isStandalone(),
  updateReady: false,
  online: isBrowser ? navigator.onLine : true,
};

const listeners = new Set<() => void>();
function set(patch: Partial<PwaState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

if (isBrowser) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own button instead of the mini-infobar
    deferredPrompt = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    set({ canPrompt: false, installed: true });
  });
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
}

/** Shows the browser's install dialog. Resolves to whether the user accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  const event = deferredPrompt;
  deferredPrompt = null;
  set({ canPrompt: false });
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

/** Activates the downloaded version; the page reloads once it takes over. */
export function applyUpdate() {
  if (!waitingWorker) {
    window.location.reload();
    return;
  }
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

/**
 * Registers /sw.js (production builds only: in development it would cache Vite's modules and
 * fight hot reload). Checks for a new version when the app comes back to the foreground.
 */
export function registerServiceWorker() {
  if (!isBrowser || !('serviceWorker' in navigator) || !import.meta.env.PROD) return;

  const trackWaiting = (reg: ServiceWorkerRegistration) => {
    const markReady = (worker: ServiceWorker | null) => {
      // Only an update: the very first install has no page to refresh.
      if (worker && navigator.serviceWorker.controller) {
        waitingWorker = worker;
        set({ updateReady: true });
      }
    };
    if (reg.waiting) markReady(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed') markReady(installing);
      });
    });
  };

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload for an update the user asked for, not the first install.
    if (reloading || !waitingWorker) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        trackWaiting(reg);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {
        // No offline support (e.g. private mode); the site works as before.
      });
  });
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => state,
    () => state,
  );
}
