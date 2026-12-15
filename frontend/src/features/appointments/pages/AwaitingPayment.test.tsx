import { screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { clockTime } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/api';

import { MyAppointmentsPage } from './MyAppointmentsPage';

const tomorrow = addDays(hospitalToday(), 1);
const startsAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
const holdExpiresAt = new Date(Date.now() + 12 * 60_000).toISOString();
const waiting = {
  id: 'a9',
  bookingNo: 'APT-0000A9A9',
  patient: { id: 'p', name: 'Asha Rao', email: '' },
  doctor: { id: 'd1', name: 'Dr. Rohan Mehta' },
  branch: { id: 'b1', name: 'Main' },
  department: { id: 'x1', name: 'Cardiology' },
  mode: 'in_person',
  date: tomorrow,
  time: '10:00',
  startsAt,
  endsAt: startsAt,
  token: 1,
  baseFee: 700,
  fee: 700,
  discount: 0,
  priority: false,
  paymentStatus: 'unpaid',
  status: 'pending_payment',
  holdExpiresAt,
  rescheduleCount: 0,
  canReschedule: false,
  bookedBy: 'patient',
  createdAt: new Date().toISOString(),
} as Appointment;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(http, 'getPage').mockImplementation(((url: string, config: { params: { scope?: string } }) =>
    Promise.resolve({
      items: url === '/appointments/mine' && config.params.scope === 'upcoming' ? [waiting] : [],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })) as never);
  vi.spyOn(http, 'get').mockImplementation(((url: string) =>
    Promise.resolve(url === '/payments/config' ? { onlineEnabled: true, gateway: 'mock' } : [])) as never);
});

it('shows an app booking waiting for its payment: until when it is held, Pay and Cancel, no counter option', async () => {
  renderWithProviders(<MyAppointmentsPage />);
  expect(await screen.findByText('Awaiting payment')).toBeInTheDocument();
  expect(
    screen.getByText(
      `Not confirmed yet. Pay by ${clockTime(holdExpiresAt)} to confirm, or the booking is released.`,
    ),
  ).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Pay ₹700' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  expect(screen.queryByText(/reception/i)).not.toBeInTheDocument();
});
