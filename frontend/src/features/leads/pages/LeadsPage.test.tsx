import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';

import { LeadsPage } from './LeadsPage';

const lead = {
  id: 'l1',
  status: 'abandoned',
  step: 'schedule',
  name: 'Asha Rao',
  phone: '9876543210',
  fatherName: 'Mohan Rao',
  age: 30,
  illness: 'Fever',
  serviceType: 'doctor',
  doctor: { id: 'd1', name: 'Dr. Ravi' },
  tests: [],
  hasAccount: false,
  attempts: 2,
  lastActivityAt: '2026-12-18T05:00:00Z',
  createdAt: '2026-12-18T04:50:00Z',
};
const getPage = vi.spyOn(http, 'getPage');
const patch = vi.spyOn(http, 'patch');
const allow = (...permissions: string[]) => useAuthStore.setState({ access: { permissions } as never });

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  getPage.mockReset().mockResolvedValue({
    items: [lead],
    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
  } as never);
  patch.mockReset().mockResolvedValue(lead as never);
});

it('lists people who left before paying, with how far they got', async () => {
  allow('leads.view');
  renderWithProviders(<LeadsPage />);
  const row = (await screen.findByText('Asha Rao')).closest('tr')!;
  expect(row).toHaveTextContent('Left unfinished');
  expect(row).toHaveTextContent('Choosing a time');
  expect(row).toHaveTextContent('Doctor Appointment');
  expect(within(row).getByRole('link', { name: '+91 98765 43210' })).toHaveAttribute(
    'href',
    'tel:9876543210',
  );
  expect(getPage).toHaveBeenCalledWith('/leads', {
    params: expect.objectContaining({ status: 'open' }) as object,
  });

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Not booked yet' }), 'converted');
  await waitFor(() =>
    expect(getPage).toHaveBeenLastCalledWith('/leads', {
      params: expect.objectContaining({ status: 'converted' }) as object,
    }),
  );
});

it('follow-up is for those who may manage leads', async () => {
  allow('leads.view');
  const { unmount } = renderWithProviders(<LeadsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Open Asha Rao' }));
  expect(screen.getByText('Mohan Rao')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Mark contacted' })).not.toBeInTheDocument();
  unmount();

  allow('leads.view', 'leads.manage');
  renderWithProviders(<LeadsPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Open Asha Rao' }));
  await userEvent.click(screen.getByRole('button', { name: 'Mark contacted' }));
  expect(patch).toHaveBeenCalledWith('/leads/l1', { contacted: true });
  await userEvent.type(screen.getByRole('textbox', { name: 'Note for the team' }), 'Call after 6');
  await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(patch).toHaveBeenCalledWith('/leads/l1', { note: 'Call after 6' });
});
