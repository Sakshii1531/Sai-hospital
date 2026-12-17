import { useEffect } from 'react';
import { create } from 'zustand';

/** What a page tells browsers and search engines: the tab title and the search snippet. */
export interface PageMeta {
  /** Without the hospital's name: that is added after it ("Find a doctor | Sai Hospital"). */
  title?: string;
  description?: string;
}

interface Entry {
  id: number;
  /** Route defaults are 0; a page's own (e.g. an article's title) is 1 and wins. */
  priority: number;
  meta: PageMeta;
}

const usePageMetaStore = create<{ entries: Entry[] }>(() => ({ entries: [] }));
let nextId = 0;

/**
 * Sets the page's title and description while the calling component is shown. Pages with their
 * own (an article, say) use the default priority, which wins over the route's general one.
 */
export function usePageMeta(meta: PageMeta, priority = 1) {
  const { title, description } = meta;
  useEffect(() => {
    const id = nextId++;
    const entry: Entry = { id, priority, meta: { title, description } };
    usePageMetaStore.setState((s) => ({ entries: [...s.entries, entry] }));
    return () => usePageMetaStore.setState((s) => ({ entries: s.entries.filter((e) => e.id !== id) }));
  }, [title, description, priority]);
}

/** The meta in force: the highest priority, then the most recently set. */
export function useCurrentPageMeta(): PageMeta {
  return usePageMetaStore((s) => {
    let best: Entry | undefined;
    for (const e of s.entries) if (!best || e.priority >= best.priority) best = e;
    return best?.meta ?? EMPTY;
  });
}

const EMPTY: PageMeta = {};
