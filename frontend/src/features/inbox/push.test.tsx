import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { resumePush, stopPush } from '@/lib/push';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { User } from '@/types/api';

import { PushCard } from './components/PushCard';

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/phone';
const subscription = {
  endpoint: ENDPOINT,
  options: { applicationServerKey: null as ArrayBuffer | null },
  unsubscribe: vi.fn(),
  toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
};
let current: typeof subscription | null;
const permission = { answer: 'granted' as NotificationPermission };
const post = vi.fn();

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  post.mockReset().mockResolvedValue(undefined);
  current = null;
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(current),
      subscribe: ({ applicationServerKey }: { applicationServerKey: Uint8Array<ArrayBuffer> }) => {
        subscription.options.applicationServerKey = applicationServerKey.buffer;
        current = subscription;
        return Promise.resolve(current);
      },
    },
  };
  const FakeNotification = {
    permission: 'default' as NotificationPermission,
    requestPermission: () => {
      FakeNotification.permission = permission.answer;
      return Promise.resolve(permission.answer);
    },
  };
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
    },
  });
  vi.spyOn(http, 'get').mockResolvedValue({ publicKey: 'AQID' } as never);
  vi.spyOn(http, 'post').mockImplementation(post);
  useAuthStore.setState({ status: 'authenticated', user: { id: 'u1', name: 'Asha' } as User });
});

const turnOn = async () => {
  permission.answer = 'granted';
  renderWithProviders(<PushCard />);
  await userEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
  await screen.findByRole('button', { name: 'Turn off' });
};

it('switches notifications on for this device, and off again', async () => {
  await turnOn();
  expect(post).toHaveBeenCalledWith('/inbox/push/subscribe', {
    endpoint: ENDPOINT,
    keys: { p256dh: 'p', auth: 'a' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
  expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith('/inbox/push/unsubscribe', { endpoint: ENDPOINT }, expect.anything());
});

it('explains what to do when the browser blocks them', async () => {
  permission.answer = 'denied';
  renderWithProviders(<PushCard />);
  await userEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
  expect(await screen.findByText(/blocked in your browser/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it('stops at sign-out, resumes for the same person, and never shows them to someone else', async () => {
  await turnOn();
  post.mockClear();
  await stopPush();
  expect(post).toHaveBeenCalledWith('/inbox/push/unsubscribe', { endpoint: ENDPOINT }, { timeout: 3000 });

  post.mockClear();
  await resumePush('u1');
  expect(post).toHaveBeenCalledWith('/inbox/push/subscribe', expect.anything());

  post.mockClear();
  await resumePush('u2');
  expect(post).toHaveBeenCalledWith('/inbox/push/unsubscribe', { endpoint: ENDPOINT }, expect.anything());
  post.mockClear();
  await resumePush('u1');
  await waitFor(() => expect(post).not.toHaveBeenCalled());
});
