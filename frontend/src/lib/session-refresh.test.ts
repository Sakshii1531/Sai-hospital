import axios, { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useAuthStore } from '@/stores/auth-store';

import { refreshSession } from './api-client';
import { queryClient } from './query-client';

const user = {
  id: 'p1',
  name: 'Asha',
  role: 'patient' as const,
  isActive: true,
  createdAt: '',
  updatedAt: '',
};
const answer = (status: number) =>
  new AxiosError(String(status), undefined, undefined, undefined, { status } as AxiosResponse);

beforeEach(() => {
  useAuthStore.getState().setSession({ accessToken: 'old', user });
  queryClient.setQueryData(['private'], 'my data');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each([
  ['no connection', new AxiosError('Network Error')],
  ['the server restarting', answer(502)],
  ['a server error', answer(500)],
  ['too many requests', answer(429)],
])('stays signed in through %s', async (_what, error) => {
  vi.spyOn(axios, 'post').mockRejectedValue(error);
  expect(await refreshSession()).toBe(false);
  expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: { id: 'p1' } });
  expect(queryClient.getQueryData(['private'])).toBe('my data');
});

it('signs out when the server says the session ended', async () => {
  vi.spyOn(axios, 'post').mockRejectedValue(answer(401));
  expect(await refreshSession()).toBe(false);
  expect(useAuthStore.getState().status).toBe('unauthenticated');
  expect(queryClient.getQueryData(['private'])).toBeUndefined();
});

it('on page load, keeps trying until the server answers instead of showing the login page', async () => {
  vi.useFakeTimers();
  useAuthStore.getState().startLoading();
  vi.spyOn(axios, 'post')
    .mockRejectedValueOnce(new AxiosError('Network Error'))
    .mockResolvedValue({ data: { data: { accessToken: 'new', user } } });

  await refreshSession();
  expect(useAuthStore.getState()).toMatchObject({ status: 'loading', unreachable: true });

  await vi.advanceTimersByTimeAsync(1_100);
  expect(useAuthStore.getState()).toMatchObject({
    status: 'authenticated',
    accessToken: 'new',
    unreachable: false,
  });
});
