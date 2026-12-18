import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { useListParams } from './use-list-params';

it('keeps both of two changes made before the page has caught up', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={['/?search=cbc&page=3']}>{children}</MemoryRouter>
  );
  const { result } = renderHook(() => useListParams(), { wrapper });
  act(() => {
    result.current.set({ mode: 'home' });
    result.current.set({ sort: 'fastest' });
  });
  expect(['search', 'mode', 'sort'].map(result.current.get)).toEqual(['cbc', 'home', 'fastest']);
  expect(result.current.page).toBe(1);
});
