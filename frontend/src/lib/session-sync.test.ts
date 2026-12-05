import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useAuthStore } from '@/stores/auth-store';
import type { User } from '@/types/api';

import { queryClient } from './query-client';
import { listenForSessionChanges } from './session-sync';

const user = (id: string, role: User['role']): User => ({
  id,
  name: `${role} ${id}`,
  email: `${id}@example.com`,
  role,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

/** Stands in for another tab of the app. */
const otherTab = new BroadcastChannel('sai-hospital-auth');
const fromOtherTab = async (message: unknown) => {
  otherTab.postMessage(message);
  await new Promise((r) => setTimeout(r, 20));
};

describe('session sync between tabs', () => {
  let stop: () => void;
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    queryClient.clear();
    stop = listenForSessionChanges();
  });
  afterEach(() => stop());

  it('switches this tab to the account signed in elsewhere, dropping the old account’s data', async () => {
    useAuthStore.getState().setSession({ accessToken: 'admin-token', user: user('a1', 'admin') });
    queryClient.setQueryData(['private'], 'admin data');

    await fromOtherTab({ type: 'session', accessToken: 'patient-token', user: user('p1', 'patient') });

    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'patient-token',
      user: { role: 'patient' },
    });
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });

  it('keeps cached data when the same account just renewed its session', async () => {
    useAuthStore.getState().setSession({ accessToken: 'old', user: user('p1', 'patient') });
    queryClient.setQueryData(['private'], 'my data');

    await fromOtherTab({ type: 'session', accessToken: 'renewed', user: user('p1', 'patient') });

    expect(useAuthStore.getState().accessToken).toBe('renewed');
    expect(queryClient.getQueryData(['private'])).toBe('my data');
  });

  it('signs this tab out when another tab signs out', async () => {
    useAuthStore.getState().setSession({ accessToken: 't', user: user('p1', 'patient') });
    queryClient.setQueryData(['private'], 'my data');

    await fromOtherTab({ type: 'signed-out' });

    expect(useAuthStore.getState()).toMatchObject({
      status: 'unauthenticated',
      user: null,
      accessToken: null,
    });
    expect(queryClient.getQueryData(['private'])).toBeUndefined();
  });
});
