import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/api';

import { MyAppointmentsPage } from './MyAppointmentsPage';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn(() => Promise.resolve()) }));

const now = new Date().toISOString();
const appointment = {
  id: 'a6',
  patient: { id: 'p', name: 'Asha Rao', email: '' },
  doctor: { id: 'd1', name: 'Dr. Meera Iyer' },
  branch: { id: 'b1', name: 'Main' },
  department: { id: 'x1', name: 'Skin' },
  mode: 'in_person',
  date: '2026-12-01',
  time: '10:00',
  startsAt: now,
  endsAt: now,
  token: 6,
  baseFee: 500,
  fee: 500,
  discount: 0,
  priority: false,
  paymentStatus: 'paid',
  status: 'completed',
  notes: '',
} as Appointment;

const getPage = vi.fn();
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  getPage.mockReset().mockImplementation((url: string, config: { params: { scope?: string } }) =>
    Promise.resolve({
      items:
        url !== '/appointments/mine' || config.params.scope === 'upcoming'
          ? []
          : [{ ...appointment, status: config.params.scope === 'cancelled' ? 'no_show' : 'completed' }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    }),
  );
  vi.spyOn(http, 'getPage').mockImplementation(getPage);
  vi.spyOn(http, 'get').mockResolvedValue([] as never);
});

it('has completed visits in their own tab, with the invoice to download', async () => {
  renderWithProviders(<MyAppointmentsPage />);
  expect(await screen.findByText('No upcoming appointments')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Completed' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Download invoice' }));
  expect(downloadFile).toHaveBeenCalledWith('/payments/invoice.pdf', 'invoice.pdf', {
    purpose: 'appointment',
    referenceId: 'a6',
  });
});

it('keeps cancelled and missed visits apart, ready to book again', async () => {
  renderWithProviders(<MyAppointmentsPage />, { route: '/?scope=cancelled' });
  expect(await screen.findByRole('link', { name: 'Book again' })).toHaveAttribute(
    'href',
    expect.stringContaining('doctor'),
  );
  expect(screen.queryByRole('button', { name: 'Download invoice' })).not.toBeInTheDocument();
});

it('opens completed visits from older links, and lists every prescription', async () => {
  renderWithProviders(<MyAppointmentsPage />, { route: '/?scope=past' });
  expect(await screen.findByRole('tab', { name: 'Completed', selected: true })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Prescriptions' }));
  expect(await screen.findByText('No prescriptions yet')).toBeInTheDocument();
  expect(getPage).toHaveBeenCalledWith('/visits/prescriptions/mine', expect.anything());
});
