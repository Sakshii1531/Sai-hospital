import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

type ParamValue = string | number | undefined | null;

/**
 * List filters and page number kept in the URL (?page=2&search=..), so filtered
 * views survive reloads and can be shared as links.
 */
export function useListParams() {
  const [params, setParams] = useSearchParams();

  const page = Math.max(1, Number(params.get('page')) || 1);
  const get = useCallback((key: string) => params.get(key) ?? '', [params]);

  /** Updates params; any change other than `page` goes back to page 1. */
  const set = useCallback(
    (updates: Record<string, ParamValue>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(updates)) {
            if (value === undefined || value === null || value === '') next.delete(key);
            else next.set(key, String(value));
          }
          if (!('page' in updates)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { page, get, set };
}

/** '' → undefined, so empty filters are left out of API calls. */
export const orUndefined = (value: string) => value || undefined;
