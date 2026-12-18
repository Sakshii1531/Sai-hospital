import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

type ParamValue = string | number | undefined | null;

/**
 * List filters and page number kept in the URL (?page=2&search=..), so filtered
 * views survive reloads and can be shared as links.
 */
export function useListParams() {
  const [params, setParams] = useSearchParams();

  // The address with every change so far. The page catches up with each change a moment later, so
  // two quick ones would otherwise start from the same address and the second would undo the first.
  const latest = useRef(params);
  /** Our own changes the page has yet to show, oldest first. */
  const pending = useRef<string[]>([]);
  useEffect(() => {
    // One of ours: newer ones may still be on their way. Otherwise (a link, Back) start afresh.
    const shown = pending.current.indexOf(params.toString());
    pending.current = shown < 0 ? [] : pending.current.slice(shown + 1);
    if (pending.current.length === 0) latest.current = params;
  }, [params]);

  const page = Math.max(1, Number(params.get('page')) || 1);
  const get = useCallback((key: string) => params.get(key) ?? '', [params]);

  /** Updates params; any change other than `page` goes back to page 1. */
  const set = useCallback(
    (updates: Record<string, ParamValue>) => {
      const next = new URLSearchParams(latest.current);
      for (const [key, value] of Object.entries(updates)) {
        if (value === undefined || value === null || value === '') next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in updates)) next.delete('page');
      latest.current = next;
      pending.current.push(next.toString());
      setParams(next, { replace: true });
    },
    [setParams],
  );

  return { page, get, set };
}

/** '' → undefined, so empty filters are left out of API calls. */
export const orUndefined = (value: string) => value || undefined;
