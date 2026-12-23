import type { HomeCollection } from './api';
import type { TimelineEntry } from './components/parts';

/** A booking's patient-visible history, as timeline entries. */
export const bookingTimeline = (b: HomeCollection): TimelineEntry[] =>
  (b.timeline ?? []).map((t, i) => ({
    key: `${t.at}-${i}`,
    action: t.action,
    at: t.at,
    note: t.note,
    actor: t.actor,
  }));
