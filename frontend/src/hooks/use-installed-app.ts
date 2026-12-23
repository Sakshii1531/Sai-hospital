import { useMediaQuery } from './use-media-query';

const FLAG_KEY = 'sai:installed-app';
/** Tailwind's `lg` breakpoint: at and above it the site is a desktop website. */
const DESKTOP_QUERY = '(min-width: 64rem)';
const STANDALONE_QUERY = '(display-mode: standalone), (display-mode: fullscreen)';

/**
 * Whether the page runs inside the installed app rather than a browser tab:
 * - a home-screen web app (PWA): `display-mode: standalone`, or iOS's `navigator.standalone`;
 * - a native wrapper (Capacitor, or any WebView) that opens the site with `?app=1` once; the
 *   flag is remembered for the rest of the session.
 * Also handy for testing: open http://localhost:5173/?app=1 in a browser.
 */
function hasAppFlag() {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('app') === '1') {
      sessionStorage.setItem(FLAG_KEY, '1');
    }
    if (sessionStorage.getItem(FLAG_KEY) === '1') return true;
  } catch {
    // Storage blocked (private mode): fall through to the other checks.
  }
  const w = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(w.Capacitor?.isNativePlatform?.() || nav.standalone);
}

const matches = (query: string) =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(query).matches;

export function useIsInstalledApp() {
  const standalone = useMediaQuery(STANDALONE_QUERY);
  return standalone || hasAppFlag();
}

/** The same check outside React (route loaders, redirects). */
export function isInstalledApp() {
  return matches(STANDALONE_QUERY) || hasAppFlag();
}

/**
 * Whether the UI should be the mobile app rather than the desktop website: inside the installed
 * app, or on any phone- or tablet-sized screen (below `lg`). Same backend, routes and features
 * either way; only the layout and navigation change.
 */
export function useIsAppMode() {
  const installed = useIsInstalledApp();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  return installed || !desktop;
}

/** The same check outside React. */
export function isAppMode() {
  return isInstalledApp() || !matches(DESKTOP_QUERY);
}
