import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';

import { authApi } from '../api/auth.api';
import { LoginForm } from './LoginForm';

vi.mock('../api/auth.api', () => ({ authApi: { adminLogin: vi.fn() } }));

const user = {
  id: '1',
  name: 'Asha',
  email: 'asha@example.com',
  role: 'admin' as const,
  isActive: true,
  createdAt: '',
  updatedAt: '',
};

async function fillAndSubmit(email: string, password: string) {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('LoginForm', () => {
  beforeEach(() => {
    vi.mocked(authApi.adminLogin).mockReset();
    useAuthStore.getState().clearSession();
  });

  it('validates before calling the API', async () => {
    renderWithProviders(<LoginForm />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(authApi.adminLogin).not.toHaveBeenCalled();
  });

  it('stores the session on success', async () => {
    vi.mocked(authApi.adminLogin).mockResolvedValue({
      user,
      access: { role: null, permissions: [] },
      accessToken: 'token',
    });
    renderWithProviders(<LoginForm />);

    await fillAndSubmit('asha@example.com', 'secret123');

    await vi.waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
    expect(useAuthStore.getState().user?.email).toBe('asha@example.com');
  });

  it('shows the server error message', async () => {
    vi.mocked(authApi.adminLogin).mockRejectedValue(
      new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Invalid email or password' }),
    );
    renderWithProviders(<LoginForm />);

    await fillAndSubmit('asha@example.com', 'wrong-pass');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
