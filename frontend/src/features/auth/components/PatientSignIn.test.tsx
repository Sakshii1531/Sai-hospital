import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';

import { authApi } from '../api/auth.api';
import { PatientSignIn } from './PatientSignIn';

vi.mock('../api/auth.api', () => ({
  authApi: { requestOtp: vi.fn(), verifyOtp: vi.fn(), completeSignup: vi.fn() },
}));

const patient = {
  id: '1',
  name: 'Asha Rao',
  mobile: '9876543210',
  role: 'patient' as const,
  isActive: true,
  createdAt: '',
  updatedAt: '',
};
const session = { user: patient, access: { role: null, permissions: [] }, accessToken: 'token' };
/** The request body the API function got (React Query also passes its own context after it). */
const lastArg = (fn: (...args: never[]) => unknown) => vi.mocked(fn).mock.calls.at(-1)?.[0];

const sent = { mobile: '+91 98765 43210', expiresInSeconds: 300, resendInSeconds: 30 };

describe('PatientSignIn', () => {
  beforeEach(() => {
    vi.mocked(authApi.requestOtp).mockReset();
    vi.mocked(authApi.verifyOtp).mockReset();
    vi.mocked(authApi.completeSignup).mockReset();
    useAuthStore.getState().clearSession();
  });

  it('checks the number before texting a code', async () => {
    renderWithProviders(<PatientSignIn />);
    await userEvent.type(screen.getByLabelText('Mobile number'), '12345');
    await userEvent.click(screen.getByRole('button', { name: /get code/i }));
    expect(await screen.findByText('Enter a valid 10-digit mobile number')).toBeInTheDocument();
    expect(authApi.requestOtp).not.toHaveBeenCalled();
  });

  it('signs a known number in as soon as the 6-digit code is typed', async () => {
    vi.mocked(authApi.requestOtp).mockResolvedValue(sent);
    vi.mocked(authApi.verifyOtp).mockResolvedValue({ status: 'signed_in', ...session });
    renderWithProviders(<PatientSignIn />);

    await userEvent.click(screen.getByLabelText('Mobile number'));
    await userEvent.paste('+91 98765-43210');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('9876543210');
    await userEvent.click(screen.getByRole('button', { name: /get code/i }));
    expect(lastArg(authApi.requestOtp)).toEqual({ mobile: '9876543210' });

    expect(await screen.findByText('+91 98765 43210')).toBeInTheDocument();
    expect(screen.getByText(/ask again in 30s/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('6-digit code'), '123456');

    expect(lastArg(authApi.verifyOtp)).toEqual({ mobile: '9876543210', code: '123456' });
    await vi.waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
  });

  it('takes 10 digits only, with the chosen country code', async () => {
    vi.mocked(authApi.requestOtp).mockResolvedValue({ ...sent, mobile: '+1 41555 50100' });
    renderWithProviders(<PatientSignIn />);
    expect(screen.getByLabelText('Country code')).toHaveValue('IN');
    await userEvent.selectOptions(screen.getByLabelText('Country code'), 'US');
    await userEvent.type(screen.getByLabelText('Mobile number'), '41a5-555 0100999');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('4155550100');
    await userEvent.click(screen.getByRole('button', { name: /get code/i }));
    expect(lastArg(authApi.requestOtp)).toEqual({ mobile: '+14155550100' });

    // "Change" brings back what was entered
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }));
    expect(screen.getByLabelText('Country code')).toHaveValue('US');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('4155550100');
  });

  it('shows a wrong code and lets the patient try again', async () => {
    vi.mocked(authApi.requestOtp).mockResolvedValue(sent);
    vi.mocked(authApi.verifyOtp).mockRejectedValue(
      new ApiError({ status: 400, code: 'BAD_REQUEST', message: "That code isn't right. 4 tries left." }),
    );
    renderWithProviders(<PatientSignIn />);
    await userEvent.type(screen.getByLabelText('Mobile number'), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /get code/i }));
    await userEvent.type(await screen.findByLabelText('6-digit code'), '000000');
    expect(await screen.findByText("That code isn't right. 4 tries left.")).toBeInTheDocument();
    expect(screen.getByLabelText('6-digit code')).toHaveValue('');
  });

  it('asks a new number for a name and the terms, then signs them in', async () => {
    vi.mocked(authApi.requestOtp).mockResolvedValue({ ...sent, devCode: '654321' });
    vi.mocked(authApi.verifyOtp).mockResolvedValue({
      status: 'new_user',
      signupToken: 'signup-token-0123456789',
      mobile: '+91 98765 43210',
    });
    vi.mocked(authApi.completeSignup).mockResolvedValue(session);
    renderWithProviders(<PatientSignIn />);

    await userEvent.type(screen.getByLabelText('Mobile number'), '9876543210');
    await userEvent.click(screen.getByRole('button', { name: /get code/i }));
    // Test mode: the code is shown and can be used in one tap
    expect(await screen.findByText('654321')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use it' }));
    expect(lastArg(authApi.verifyOtp)).toEqual({ mobile: '9876543210', code: '654321' });

    await userEvent.type(await screen.findByLabelText('Full name'), 'Asha Rao');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('Please accept the Terms of use and Privacy policy')).toBeInTheDocument();
    expect(authApi.completeSignup).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(lastArg(authApi.completeSignup)).toEqual({
      signupToken: 'signup-token-0123456789',
      name: 'Asha Rao',
      acceptTerms: true,
    });
    await vi.waitFor(() => expect(useAuthStore.getState().status).toBe('authenticated'));
  });
});
