import { describe, expect, it, vi } from 'vitest';

import { applyLiveEvent, parseEvents } from './live-updates';
import { queryClient } from './query-client';

describe('live updates', () => {
  it('splits the stream into events, keeping a half-received one for later', () => {
    const { events, rest } = parseEvents(
      'retry: 5000\n\n: ping\n\nevent: invalidate\ndata: {"keys":[["home-visits"]]}\n\nevent: inval',
    );
    expect(events).toEqual([{ event: 'invalidate', data: '{"keys":[["home-visits"]]}' }]);
    expect(rest).toBe('event: inval');
  });

  it('refetches every key an event names, and ignores what it cannot read', () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    applyLiveEvent('{"keys":[["home-visits"],["inbox"]]}');
    applyLiveEvent('not json');
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([['home-visits'], ['inbox']]);
    invalidate.mockRestore();
  });
});
