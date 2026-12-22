import { act, render, screen } from '@testing-library/react';
import axios, { AxiosError, type AxiosResponse } from 'axios';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, expect, it, vi } from 'vitest';

import { GuestOnly, RequireAuth } from '@/features/auth';
import { useAuthStore } from '@/stores/auth-store';
import type { Role, User } from '@/types/api';

import { enterPath } from './api-client';
import { setActivePanel } from './panel';

afterEach(() => {
  vi.restoreAllMocks();
  setActivePanel('patient');
});

const user = (role: Role): User => ({
  id: role,
  name: role,
  role,
  isActive: true,
  createdAt: '',
  updatedAt: '',
});

it('switches a tab between the patient and the staff session as it crosses panels', async () => {
  const signedIn = { patient: true, admin: false };
  const post = vi.spyOn(axios, 'post').mockImplementation((_url, _body, config) => {
    const panel = (config!.headers as Record<string, 'patient' | 'admin'>)['X-Panel']!;
    return signedIn[panel]
      ? Promise.resolve({ data: { data: { accessToken: `${panel}-token`, user: user(panel) } } })
      : Promise.reject(
          new AxiosError('401', undefined, undefined, undefined, { status: 401 } as AxiosResponse),
        );
  });
  useAuthStore.getState().setSession({ accessToken: 'patient-token', user: user('patient') });
  const router = createMemoryRouter([
    { element: <RequireAuth roles={['patient']} />, children: [{ path: '/', element: <p>patient home</p> }] },
    { element: <GuestOnly />, children: [{ path: '/admin/login', element: <p>admin login</p> }] },
    {
      element: <RequireAuth roles={['admin']} loginPath="/admin/login" />,
      children: [{ path: '/admin', element: <p>admin home</p> }],
    },
  ]);
  router.subscribe(({ location }) => enterPath(location.pathname));
  render(<RouterProvider router={router} />);
  expect(screen.getByText('patient home')).toBeInTheDocument();

  // Signed in as a patient only: the admin panel asks for its own sign-in.
  await act(() => router.navigate('/admin'));
  expect(await screen.findByText('admin login')).toBeInTheDocument();

  // Back on the website the patient is still signed in.
  await act(() => router.navigate('/'));
  expect(await screen.findByText('patient home')).toBeInTheDocument();

  signedIn.admin = true;
  await act(() => router.navigate('/admin'));
  expect(await screen.findByText('admin home')).toBeInTheDocument();
  expect(useAuthStore.getState().accessToken).toBe('admin-token');
  expect(post).toHaveBeenCalledTimes(3);
});
