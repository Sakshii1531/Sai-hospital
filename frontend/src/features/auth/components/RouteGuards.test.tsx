import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { panelForPath, setActivePanel } from '@/lib/panel';
import { useAuthStore } from '@/stores/auth-store';
import type { Role } from '@/types/api';

import { GuestOnly, RequireAuth } from './RouteGuards';

function renderAt(path: string) {
  setActivePanel(panelForPath(path));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<p>patient login</p>} />
            <Route path="/admin/login" element={<p>admin login</p>} />
          </Route>
          <Route element={<RequireAuth roles={['patient']} loginPath="/login" />}>
            <Route path="/" element={<p>patient home</p>} />
          </Route>
          <Route element={<RequireAuth roles={['admin']} loginPath="/admin/login" />}>
            <Route path="/admin" element={<p>admin home</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const signInAs = (role: Role) =>
  useAuthStore.getState().setSession({
    accessToken: 'token',
    user: {
      id: '1',
      name: 'Test User',
      email: 't@example.com',
      role,
      isActive: true,
      createdAt: '',
      updatedAt: '',
    },
  });

describe('route guards', () => {
  beforeEach(() => useAuthStore.getState().clearSession());

  it('sends signed-out visitors to the login page of the panel they asked for', () => {
    renderAt('/admin');
    expect(screen.getByText('admin login')).toBeInTheDocument();
  });

  it('sends signed-out patients to the patient login', () => {
    renderAt('/');
    expect(screen.getByText('patient login')).toBeInTheDocument();
  });

  it('opens the admin panel for admins', () => {
    signInAs('admin');
    renderAt('/admin');
    expect(screen.getByText('admin home')).toBeInTheDocument();
  });

  it('blocks patients from the admin panel', () => {
    signInAs('patient');
    renderAt('/admin');
    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByText('admin home')).not.toBeInTheDocument();
  });

  it('redirects signed-in users away from login to their own panel', () => {
    signInAs('admin');
    renderAt('/admin/login');
    expect(screen.getByText('admin home')).toBeInTheDocument();
  });
});
