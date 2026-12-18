import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/api';

import { MyAppointmentsPage } from './MyAppointmentsPage';

const today = hospitalToday();
const tomorrow = addDays(today, 1);
const startsAt = new Date(Date.now() - 60 * 60_000).toISOString();
const missed = {
  id: 'a7',
  bookingNo: 'APT-AF108F3B',
  patient: { id: 'p', name: 'Asha Rao', email: '' },
  doctor: { id: 'd1', name: 'Dr. Rohan Mehta' },
  branch: { id: 'b1', name: 'sai branch 1' },
  department: { id: 'x1', name: 'Cardiology' },
  mode: 'in_person',
  date: today,
  time: '17:30',
  startsAt,
  endsAt: startsAt,
  token: 2,
  baseFee: 700,
  fee: 700,
  discount: 0,
  priority: false,
  paymentStatus: 'paid',
  status: 'missed',
  rescheduleCount: 0,
  canReschedule: true,
  checkInUntil: tomorrow,
  validUntil: tomorrow,
  missedAt: new Date().toISOString(),
  bookedBy: 'patient',
  createdAt: startsAt,
} as Appointment;

const post = vi.fn();
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(http, 'getPage').mockImplementation(((url: string, config: { params: { scope?: string } }) =>
    Promise.resolve({
      items: url === '/appointments/mine' && config.params.scope === 'upcoming' ? [missed] : [],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })) as never);
  vi.spyOn(http, 'get').mockImplementation(((url: string, config?: { params?: { date?: string } }) =>
    Promise.resolve(
      url === '/appointments/availability'
        ? {
            doctorId: 'd1',
            date: config?.params?.date,
            slotMinutes: 30,
            fee: 700,
            slots: [{ time: '11:00', startsAt: `${config?.params?.date}T05:30:00.000Z`, available: true }],
          }
        : [],
    )) as never);
  post.mockReset().mockResolvedValue({ ...missed, status: 'booked', date: tomorrow, time: '11:00' });
  vi.spyOn(http, 'post').mockImplementation(post as never);
});

it('shows a missed visit with how long it stays valid, and a free new time up to then', async () => {
  renderWithProviders(<MyAppointmentsPage />);
  const dayText = formatDate(tomorrow, { weekday: 'short', day: 'numeric', month: 'short' });
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  expect(screen.getByText(/You missed this appointment, so its time was given to others/)).toHaveTextContent(
    `Your booking is valid till ${dayText}: pick a new time at no extra charge, or walk in`,
  );
  // Nothing to cancel, and the QR stays for a walk-in at the reception.
  expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  expect(screen.getByText('No extra charge for a new time.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: `Reschedule (valid till ${dayText})` }));
  const dialog = await screen.findByRole('dialog', { name: 'Pick a new time' });
  expect(within(dialog).getByText(/Missed:/)).toBeInTheDocument();
  expect(within(dialog).getByText(/no extra charge; the payment carries over/)).toHaveTextContent(
    `Your booking is valid till ${dayText}, so pick a day up to then.`,
  );
  // Only the days it is still valid on.
  const days = within(within(dialog).getByRole('grid', { name: 'Date' }))
    .getAllByRole('button')
    .filter((day) => !(day as HTMLButtonElement).disabled);
  expect(days.map((day) => day.dataset.date)).toEqual([today, tomorrow]);

  await userEvent.click(days[1]!);
  await userEvent.click(await within(dialog).findByRole('button', { name: /11:00/ }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm new time' }));
  expect(post).toHaveBeenCalledWith('/appointments/a7/reschedule', { date: tomorrow, time: '11:00' });
});

it('lists an expired visit with the closed ones, without a new time', async () => {
  vi.spyOn(http, 'getPage').mockImplementation(((url: string, config: { params: { scope?: string } }) =>
    Promise.resolve({
      items:
        url === '/appointments/mine' && config.params.scope === 'cancelled'
          ? [{ ...missed, status: 'expired', canReschedule: false, checkInUntil: undefined }]
          : [],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    })) as never);
  renderWithProviders(<MyAppointmentsPage />, { route: '/?scope=cancelled' });
  expect(await screen.findByText('Expired')).toBeInTheDocument();
  expect(screen.getByText(/this booking has expired/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Reschedule/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Book again' })).toBeInTheDocument();
});
