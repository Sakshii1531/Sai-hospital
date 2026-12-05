import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAuthStore } from '@/stores/auth-store';
import type { Role } from '@/types/api';

import { SupportChat } from './SupportChat';

function renderChat() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Settings already loaded, so nothing is fetched.
  client.setQueryData(['settings'], { chatEnabled: true, supportPhone: '+91 20 4000 1000' });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SupportChat open />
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
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  });

describe('SupportChat', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    localStorage.clear();
  });

  it('asks a website guest who they are', () => {
    renderChat();
    expect(screen.getByLabelText('Your name')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile number')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start chat/i })).toBeInTheDocument();
  });

  it('sends signed-in staff to the admin console instead of the visitor form', () => {
    signInAs('admin');
    renderChat();
    expect(screen.getByText(/signed in as hospital staff/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open support chat/i })).toHaveAttribute(
      'href',
      '/admin/support',
    );
    expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start chat/i })).not.toBeInTheDocument();
  });
});
