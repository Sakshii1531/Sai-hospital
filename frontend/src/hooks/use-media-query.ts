import { useSyncExternalStore } from 'react';

/** Whether a CSS media query currently matches; re-renders when it changes (rotate, resize). */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * Desktop (website layout) vs phone and tablet (app layout). Matches Tailwind's `lg` breakpoint,
 * so components and CSS classes switch at exactly the same width.
 */
export const useIsDesktop = () => useMediaQuery('(min-width: 64rem)');
