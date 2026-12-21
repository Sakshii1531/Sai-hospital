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

it('lists the latest booking first, and points out the soonest visit', async () => {
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const visit = (id: string, doctor: string, startsAt: string, createdAt: string, token: number) =>
    ({
      ...appointment,
      id,
      bookingNo: `APT-${id}`,
      doctor: { id, name: doctor },
      status: 'booked',
      date: startsAt.slice(0, 10),
      time: '10:00',
      startsAt,
      endsAt: startsAt,
      token,
      createdAt,
    }) as Appointment;
  const soonest = visit('v1', 'Dr. Meera Iyer', at(24), at(-2), 3);
  const latest = visit('v2', 'Dr. Asha Rao', at(48), at(-1), 7);
  getPage.mockImplementation((url: string) =>
    Promise.resolve({
      items: url === '/appointments/mine' ? [soonest, latest] : [],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    }),
  );
  renderWithProviders(<MyAppointmentsPage />);
  await screen.findByText('Dr. Asha Rao');
  const names = screen.getAllByText(/^Dr\. (Asha Rao|Meera Iyer)$/).map((n) => n.textContent);
  expect(names).toEqual(['Dr. Asha Rao', 'Dr. Meera Iyer']);
  expect(screen.getByText('Your next visit').parentElement).toHaveTextContent(/Dr\. Meera Iyer/);
  expect(screen.getByText('Your next visit').closest('div')?.parentElement).toHaveTextContent('Token 3');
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
