import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { hospitalToday } from '@/lib/hospital-date';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { LabTicket, Permission } from '@/types/api';

import { LabQueuePage } from './LabQueuePage';

const date = hospitalToday();
const ticket = (o: Partial<LabTicket> & { name: string }): LabTicket => ({
  orderId: o.name,
  orderNo: `LAB-${o.name}`,
  branch: { id: 'm', name: 'Main' },
  date,
  collectionWindow: 'anytime',
  state: 'waiting',
  status: 'ordered',
  tests: [{ name: 'Lipid profile', code: 'LIP', sampleType: 'Blood', fastingHours: 10 }],
  paymentStatus: 'paid',
  total: 600,
  ...o,
});
const tickets = [
  ticket({
    name: 'Asha',
    ticketNo: 1,
    bookingNo: 'BK-1',
    doctorVisit: { time: '10:00', state: 'waiting' },
  }),
  ticket({ name: 'Bina', state: 'expected' }),
  ticket({ name: 'Charu', state: 'collected', status: 'sample_collected' }),
];
const patch = vi.fn();
const signIn = (...permissions: Permission[]) =>
  useAuthStore.setState({ access: { role: null, permissions } });

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  signIn('lab_orders.view', 'lab_orders.manage');
  vi.spyOn(http, 'get').mockImplementation((url: string) =>
    Promise.resolve(
      (url === '/bookings/lab-queue'
        ? { date, summary: { waiting: 1, expected: 1, collected: 1, reportReady: 0 }, tickets }
        : []) as never,
    ),
  );
  vi.spyOn(http, 'getPage').mockResolvedValue({ items: [], meta: {} } as never);
  patch.mockReset().mockResolvedValue({});
  vi.spyOn(http, 'patch').mockImplementation(patch);
});

it('lists who was checked in by ticket, and takes the sample with one click', async () => {
  renderWithProviders(<LabQueuePage />);
  const row = within((await screen.findByText('Asha')).closest('li')!);
  expect(row.getByText('Lipid profile')).toBeInTheDocument();
  expect(row.getByText('Ask if they are fasting: 10 hours')).toBeInTheDocument();
  expect(row.getByText('Also waiting for the doctor')).toBeInTheDocument();
  expect(screen.queryByText('Bina')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Sample collected from Asha' }));
  expect(patch).toHaveBeenCalledWith('/diagnostics/orders/Asha/status', { status: 'sample_collected' });
  expect(await screen.findByText(/Send them to the doctor’s waiting area next/)).toBeInTheDocument();
});

it('asks before taking a sample of someone who was not checked in', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  renderWithProviders(<LabQueuePage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Expected (1)' }));
  const button = screen.getByRole('button', { name: 'Sample collected from Bina' });
  await userEvent.click(button);
  expect(patch).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(confirm).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
});

it('leads from a collected sample to its order, to upload the report', async () => {
  renderWithProviders(<LabQueuePage />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Collected (1)' }));
  expect(screen.getByRole('link', { name: 'Upload report' })).toHaveAttribute(
    'href',
    '/admin/lab-orders?search=LAB-Charu',
  );
});

it('is read only without the permission to manage lab orders', async () => {
  signIn('lab_orders.view');
  renderWithProviders(<LabQueuePage />);
  expect(await screen.findByText('Asha')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Sample collected/ })).not.toBeInTheDocument();
});

it('opens a focused sample collection card: identity, tests, fasting and preparation, branch and payment', async () => {
  const checkedInAt = new Date().toISOString();
  vi.mocked(http.get).mockImplementation((url: string) =>
    Promise.resolve(
      (url === '/bookings/lab-queue'
        ? { date, summary: { waiting: 1, expected: 1, collected: 1, reportReady: 0 }, tickets }
        : url === '/bookings/lab-queue/Asha'
          ? {
              orderId: 'Asha',
              orderNo: 'LAB-Asha',
              bookingNo: 'BK-1',
              ticketNo: 1,
              person: { name: 'Asha', age: 34, gender: 'female', phone: '+91 98765 43210' },
              state: 'waiting',
              checkedInAt,
              date,
              collectionWindow: 'fasting_morning',
              tests: [
                {
                  name: 'Lipid profile',
                  code: 'LIP',
                  sampleType: 'Blood',
                  fastingHours: 10,
                  preparation: 'Only water after dinner.',
                  status: 'to_collect',
                },
                { name: 'Thyroid', code: 'TSH', status: 'cancelled' },
              ],
              fastingHours: 10,
              branch: { id: 'm', name: 'Main' },
              orderStatus: 'ordered',
              paymentStatus: 'paid',
              free: false,
            }
          : []) as never,
    ),
  );
  renderWithProviders(<LabQueuePage />);
  await userEvent.click(await screen.findByRole('button', { name: "View Asha's sample collection card" }));

  const card = within(await screen.findByRole('dialog', { name: 'Sample collection · Token 1' }));
  const who = within(card.getByRole('region', { name: 'Patient' }));
  expect(await who.findByText('Asha')).toBeInTheDocument();
  expect(who.getByText('34 yrs · Female')).toBeInTheDocument();
  expect(who.getByText('BK-1')).toBeInTheDocument();
  expect(who.getByText('LAB-Asha')).toBeInTheDocument();
  expect(who.getByText(/Checked in at/)).toBeInTheDocument();

  const tests = within(card.getByRole('region', { name: 'Tests (1)' }));
  expect(within(tests.getByText('Lipid profile').closest('li')!).getByText('To collect')).toBeInTheDocument();
  expect(within(tests.getByText('Thyroid').closest('li')!).getByText('Cancelled')).toBeInTheDocument();

  const prep = within(card.getByRole('region', { name: 'Fasting & preparation' }));
  expect(prep.getByText('Fasting required: 10 hours')).toBeInTheDocument();
  expect(prep.getByText('Only water after dinner.')).toBeInTheDocument();

  const order = within(card.getByRole('region', { name: 'Branch & order' }));
  expect(order.getByText('Main')).toBeInTheDocument();
  expect(order.getByText('Confirmed')).toBeInTheDocument();
  expect(order.getByText('Paid')).toBeInTheDocument();

  await userEvent.click(card.getByRole('button', { name: 'Mark sample collected from Asha' }));
  await waitFor(() =>
    expect(patch).toHaveBeenCalledWith('/diagnostics/orders/Asha/status', { status: 'sample_collected' }),
  );
});
