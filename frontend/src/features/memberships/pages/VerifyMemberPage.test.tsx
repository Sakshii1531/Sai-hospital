import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { Access, MemberVerification } from '@/types/api';

import { memberVerifyUrl } from '../verify-link';
import { VerifyMemberPage } from './VerifyMemberPage';

const ACTIVE: MemberVerification = {
  memberNo: 'MEM-7K2P-9XQ4',
  status: 'active',
  plan: 'Gold',
  validFrom: '2026-01-10T00:00:00.000Z',
  validUntil: '2027-01-10T00:00:00.000Z',
};

let verification: MemberVerification | ApiError = ACTIVE;

function open(memberNo = 'MEM-7K2P-9XQ4') {
  renderWithProviders(
    <Routes>
      <Route path="/verify/member/:memberNo" element={<VerifyMemberPage />} />
      <Route path="/admin/members" element={<p>full member record</p>} />
    </Routes>,
    { route: `/verify/member/${memberNo}` },
  );
}

const signInStaff = (permissions: string[]) =>
  useAuthStore.getState().setSession({
    accessToken: 'token',
    user: {
      id: '1',
      name: 'Reception',
      email: 'r@example.com',
      role: 'admin',
      isActive: true,
      createdAt: '',
      updatedAt: '',
    },
    access: { role: null, permissions } as unknown as Access,
  });

describe('membership check page (the card QR link)', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    verification = ACTIVE;
    vi.spyOn(http, 'get').mockImplementation((url: string) => {
      if (url.startsWith('/memberships/verify/'))
        return verification instanceof ApiError
          ? Promise.reject(verification)
          : Promise.resolve(verification);
      return Promise.resolve({});
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('the QR code holds a link a phone camera opens', () => {
    expect(memberVerifyUrl('MEM-7K2P-9XQ4', 'https://hospital.example')).toBe(
      'https://hospital.example/verify/member/MEM-7K2P-9XQ4',
    );
  });

  it('shows anyone only the status, plan, member ID and dates', async () => {
    open('mem-7k2p-9xq4');
    expect(await screen.findByText('Active membership')).toBeInTheDocument();
    expect(screen.getByText('MEM-7K2P-9XQ4')).toBeInTheDocument();
    expect(screen.getByText('Gold membership')).toBeInTheDocument();
    expect(screen.getByText('Valid until')).toBeInTheDocument();
    expect(http.get).toHaveBeenCalledWith('/memberships/verify/MEM-7K2P-9XQ4');
    expect(screen.getByRole('link', { name: /hospital staff\? sign in/i })).toBeInTheDocument();
  });

  it('says plainly when it has expired', async () => {
    verification = { ...ACTIVE, status: 'expired' };
    open();
    expect(await screen.findByText('Expired')).toBeInTheDocument();
    expect(screen.getByText('Ended on')).toBeInTheDocument();
  });

  it('an unknown ID is "not found", not an error', async () => {
    verification = new ApiError({
      status: 404,
      code: 'NOT_FOUND',
      message: 'No membership has this member ID',
    });
    open('MEM-AAAA-BBBB');
    expect(await screen.findByText('No membership found')).toBeInTheDocument();
  });

  it('opens the full record for staff who may see members', async () => {
    signInStaff(['memberships.view']);
    open();
    expect(await screen.findByText('full member record')).toBeInTheDocument();
  });

  it('other staff get the public check only', async () => {
    signInStaff(['appointments.view']);
    open();
    expect(await screen.findByText('Active membership')).toBeInTheDocument();
    expect(screen.getByText("Your account can't open member records.")).toBeInTheDocument();
    expect(screen.queryByText('full member record')).not.toBeInTheDocument();
  });
});
