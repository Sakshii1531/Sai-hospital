import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { DeskVisit } from '@/types/api';

import { completeMobile } from '../desk';
import { FrontDeskPage } from './FrontDeskPage';

const ref = (name: string) => ({ id: name, name });
const visit = (token: number, o: Partial<DeskVisit> = {}): DeskVisit => ({
  id: `v${token}`,
  bookingNo: `APT-0000000${token}`,
  name: `Patient ${token}`,
  phone: `987654321${token}`,
  doctor: ref('Dr. Asha Rao'),
  department: ref('Skin'),
  date: '2026-12-14',
  time: '10:00',
  startsAt: '2026-12-14T04:30:00.000Z',
  token,
  priority: false,
  state: 'expected',
  fee: 500,
  payment: 'unpaid',
  canCheckIn: true,
  canUndoCheckIn: false,
  ...o,
});
const waiting: Partial<DeskVisit> = { state: 'waiting', canCheckIn: false, canUndoCheckIn: true };

let visits: DeskVisit[];
let patient: unknown;
const get = vi.fn();
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  useAuthStore.setState({ access: { role: null, permissions: ['front_desk.use'] } });
  visits = [visit(1), visit(2, waiting), visit(3, { state: 'done', canCheckIn: false, payment: 'paid' })];
  patient = null;
  get.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      {
        '/front-desk/today': {
          branch: ref('Main'),
          date: '2026-12-14',
          summary: { total: 3, expected: 1, waiting: 1, withDoctor: 0, done: 1, unpaid: 2 },
          visits,
        },
        '/front-desk/doctors': [
          {
            ...ref('Dr. Asha Rao'),
            department: ref('Skin'),
            fee: 500,
            waiting: 1,
            nowServing: null,
            freeTimes: ['11:20', '11:40'],
          },
        ],
        '/front-desk/patient': { patient },
        '/front-desk/quote': { baseFee: 500, fee: 500 },
      }[url],
    ),
  );
  vi.spyOn(http, 'get').mockImplementation(get);
  vi.spyOn(http, 'getPage').mockResolvedValue({ items: [], meta: {} } as never);
});

it('checks a patient in with one click, then offers to take the fee', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue(visit(1, waiting) as never);
  renderWithProviders(<FrontDeskPage />);

  // Who hasn't arrived comes first; the others are in their own tabs.
  expect(await screen.findByText('Patient 1')).toBeInTheDocument();
  expect(screen.queryByText('Patient 2')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Check in Patient 1' }));
  expect(post).toHaveBeenCalledWith('/front-desk/visits/v1/check-in', undefined, expect.anything());

  const note = within((await screen.findByText(/is checked in and now in/)).closest('[role=status]')!);
  expect(note.getByText(/The fee is still to be paid/)).toBeInTheDocument();
  expect(note.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  await userEvent.click(note.getByRole('button', { name: /Collect/ }));
  await userEvent.click(screen.getByRole('radio', { name: 'UPI' }));
  await userEvent.click(screen.getByRole('button', { name: /Mark .*500 as paid/ }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/front-desk/visits/v1/payment', { method: 'upi' }, expect.anything()),
  );
});

it('searches every list at once', async () => {
  renderWithProviders(<FrontDeskPage />);
  await screen.findByText('Patient 1');
  const box = screen.getByRole('searchbox', { name: 'Name, phone or booking ID' });
  await userEvent.type(box, 'apt-0000');
  expect(await screen.findByText('Patient 3')).toBeInTheDocument();
  expect(screen.getByText('Patient 2')).toBeInTheDocument();
  expect(box).toHaveFocus(); // the list changes, the typing goes on
  expect(get).toHaveBeenCalledWith('/front-desk/today', {
    params: { branchId: undefined, search: 'apt-0000' },
  });
});

it('books a new walk-in: name, doctor, next free time and cash', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue(visit(4, { ...waiting, payment: 'paid' }) as never);
  renderWithProviders(<FrontDeskPage />);
  await screen.findByText('Patient 1');
  await userEvent.click(screen.getByRole('button', { name: 'New walk-in' }));
  await userEvent.click(screen.getByRole('button', { name: 'Book & check in' }));
  expect(screen.getByText('Enter a valid 10-digit mobile number')).toBeInTheDocument();
  expect(screen.getByText('Choose a doctor', { selector: 'p' })).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('Mobile number'), '98765 43210');
  await userEvent.type(await screen.findByLabelText('Full name'), 'Vikram Walker');
  await userEvent.selectOptions(screen.getByLabelText('Doctor'), 'Dr. Asha Rao');
  expect(screen.getByLabelText('Time today')).toHaveValue('11:20');
  expect(await screen.findByText('₹500', { selector: 'span' })).toBeInTheDocument();
  // Money is never recorded unless someone says it was taken.
  await userEvent.click(screen.getByRole('button', { name: 'Book & check in' }));
  expect(screen.getByText(/or Pay later/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('radio', { name: 'Cash' }));
  await userEvent.click(screen.getByRole('button', { name: 'Book & check in' }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/front-desk/walk-ins',
      {
        mobile: '9876543210',
        name: 'Vikram Walker',
        doctorId: 'Dr. Asha Rao',
        time: '11:20',
        paymentMethod: 'cash',
      },
      expect.anything(),
    ),
  );
  expect(await screen.findByText('Token 4: Patient 4')).toBeInTheDocument();
});

it('knows a registered patient and their family', async () => {
  patient = { id: 'p1', name: 'Asha Rao', family: [{ id: 'm1', name: 'Mini Rao', relation: 'child' }] };
  const post = vi.spyOn(http, 'post').mockResolvedValue(visit(4, waiting) as never);
  renderWithProviders(<FrontDeskPage />);
  await screen.findByText('Patient 1');
  await userEvent.click(screen.getByRole('button', { name: 'New walk-in' }));
  await userEvent.type(screen.getByLabelText('Mobile number'), '+91 9876543210');
  await userEvent.click(await screen.findByRole('button', { name: 'Mini Rao (Child)' }));
  await userEvent.selectOptions(screen.getByLabelText('Doctor'), 'Dr. Asha Rao');
  await userEvent.selectOptions(screen.getByLabelText('Time today'), 'End of the queue');
  await userEvent.click(await screen.findByRole('radio', { name: 'Pay later' }));
  await userEvent.click(screen.getByRole('button', { name: 'Book & check in' }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/front-desk/walk-ins',
      { mobile: '9876543210', familyMemberId: 'm1', doctorId: 'Dr. Asha Rao' },
      expect.anything(),
    ),
  );
});

it('says what is missing when the account has no branch', async () => {
  get.mockRejectedValue(
    new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Your account has no branch yet.' }),
  );
  renderWithProviders(<FrontDeskPage />);
  expect(await screen.findByText(/no branch yet/)).toBeInTheDocument();
});

it('reads a mobile in any spelling, once it is complete', () => {
  expect(completeMobile('98765')).toBeNull();
  expect(completeMobile('098765-43210')).toBe('9876543210');
  expect(completeMobile('+91 98765 43210')).toBe('9876543210');
  expect(completeMobile('+1 (415) 555-0100')).toBe('+14155550100');
});
