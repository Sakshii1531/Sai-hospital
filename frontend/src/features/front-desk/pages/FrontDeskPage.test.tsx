import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { DeskArrival, DeskLab, DeskVisit } from '@/types/api';

import { completeMobile, inTab } from '../desk';
import { FrontDeskHome, FrontDeskPage } from './FrontDeskPage';

const ref = (name: string) => ({ id: name, name });

function Address() {
  return <p data-testid="address">{useLocation().pathname}</p>;
}
/** The desk at its address, `/admin/front-desk/<branch>` (the branch "Main" unless said). */
const renderDesk = (branch = 'Main') =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/front-desk" element={<FrontDeskHome />} />
      <Route
        path="/admin/front-desk/:branchId"
        element={
          <>
            <FrontDeskPage />
            <Address />
          </>
        }
      />
    </Routes>,
    { route: branch ? `/admin/front-desk/${branch}` : '/admin/front-desk' },
  );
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
const lab = (o: Partial<DeskLab> = {}): DeskLab => ({
  id: 'l1',
  orderNo: 'LAB-261214-7KQ2XA',
  tests: 2,
  fastingHours: 10,
  date: '2026-12-14',
  state: 'expected',
  total: 900,
  payment: 'unpaid',
  canCheckIn: true,
  early: false,
  canUndoCheckIn: false,
  ...o,
});
const here = { state: 'waiting' as const, canCheckIn: false, canUndoCheckIn: true };
const unpaid = (part?: { payment: string }, amount = 0) => (part?.payment === 'unpaid' ? amount : 0);
/** One row of the list, with the fields the server derives from the parts. */
const arrival = (id: number, v?: DeskVisit, l?: DeskLab, o: Partial<DeskArrival> = {}): DeskArrival => ({
  id: `a${id}`,
  kind: v && l ? 'combined' : v ? 'visit' : 'lab',
  bookingNo: v && l ? `BK-0000000${id}` : (v?.bookingNo ?? l!.orderNo),
  name: `Patient ${id}`,
  phone: `987654321${id}`,
  state: [v?.state, l?.state].includes('waiting') ? 'here' : v?.state === 'done' ? 'done' : 'expected',
  partlyDone: false,
  ...(v && { visit: v }),
  ...(l && { lab: l }),
  due: unpaid(v, v?.fee) + unpaid(l, l?.total),
  refundDue: 0,
  canCheckIn: Boolean(v?.canCheckIn || l?.canCheckIn),
  ...o,
});

let arrivals: DeskArrival[];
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
  arrivals = [
    arrival(1, visit(1)),
    arrival(2, visit(2, here)),
    arrival(3, visit(3, { state: 'done', canCheckIn: false, payment: 'paid' })),
  ];
  patient = null;
  get.mockReset().mockImplementation((url: string) =>
    Promise.resolve(
      {
        '/front-desk/today': {
          branch: ref('Main'),
          date: '2026-12-14',
          summary: { total: 3, expected: 1, waiting: 1, atLab: 0, withDoctor: 0, done: 1, unpaid: 2 },
          arrivals,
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
        '/front-desk/branches': [{ ...ref('Main'), today: 3 }],
        '/front-desk/quote': { baseFee: 500, fee: 500 },
      }[url],
    ),
  );
  vi.spyOn(http, 'get').mockImplementation(get);
  vi.spyOn(http, 'getPage').mockResolvedValue({ items: [], meta: {} } as never);
});

it('checks a patient in with one click, then offers to take the fee', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue(arrival(1, visit(1, here)) as never);
  renderDesk();

  // Who hasn't arrived comes first; the others are in their own tabs.
  expect(await screen.findByText('Patient 1')).toBeInTheDocument();
  expect(screen.queryByText('Patient 2')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Check in Patient 1' }));
  expect(post).toHaveBeenCalledWith('/front-desk/arrivals/a1/check-in', {}, expect.anything());

  const note = within((await screen.findByText(/is checked in\./)).closest('[role=status]')!);
  expect(note.getByText(/Token 1 in Dr. Asha Rao's queue.*₹500 is still to be paid/)).toBeInTheDocument();
  expect(note.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  await userEvent.click(note.getByRole('button', { name: /Collect/ }));
  await userEvent.click(screen.getByRole('radio', { name: 'UPI' }));
  await userEvent.click(screen.getByRole('button', { name: /Mark .*500 as paid/ }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/front-desk/arrivals/a1/payment',
      { method: 'upi' },
      expect.anything(),
    ),
  );
});

it('shows the details of a booking, and checks in from there', async () => {
  const listed = get.getMockImplementation()!;
  get.mockImplementation((url: string) =>
    url === '/front-desk/arrivals/a1'
      ? Promise.resolve({
          ...arrival(1, visit(1, { payment: 'paid' }), lab({ tests: 1 }), { bookedUnder: 'Ravi Rao' }),
          branch: ref('Main'),
          relation: 'child',
          gender: 'female',
          visitDetails: {
            endsAt: '2026-12-14T04:50:00.000Z',
            baseFee: 600,
            discount: 100,
            paid: {
              method: 'cash',
              at: '2026-12-14T04:00:00.000Z',
              invoiceNo: 'INV/26-27/0001',
              takenBy: 'Riya',
              together: false,
            },
            bookedBy: 'patient',
            createdAt: '2026-12-13T04:30:00.000Z',
            rescheduleCount: 0,
          },
          labDetails: {
            subtotal: 900,
            discount: 0,
            bookedBy: 'patient',
            createdAt: '2026-12-13T04:30:00.000Z',
          },
          refunds: [
            {
              id: 'r1',
              label: 'Lipid profile (cancelled)',
              amount: 400,
              status: 'manual',
              method: 'cash',
              createdAt: '2026-12-13T05:30:00.000Z',
            },
          ],
        })
      : listed(url),
  );
  const post = vi.spyOn(http, 'post').mockResolvedValue(arrival(1, visit(1, here)) as never);
  renderDesk();
  await userEvent.click(await screen.findByRole('button', { name: 'View details of Patient 1' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Booking details' }));
  expect(await dialog.findByText(/taken by Riya/)).toBeInTheDocument();
  expect(dialog.getByText('Invoice INV/26-27/0001')).toBeInTheDocument();
  expect(dialog.getByText(/Child/)).toBeInTheDocument();
  expect(dialog.getByText('1 lab test')).toBeInTheDocument();
  expect(dialog.getByText('To give back')).toBeInTheDocument();
  expect(dialog.getByText('Not given: email, date of birth')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Check in' }));
  expect(post).toHaveBeenCalledWith('/front-desk/arrivals/a1/check-in', {}, expect.anything());
  expect(await screen.findByText(/is checked in\./)).toBeInTheDocument();
});

describe('a doctor visit and lab tests in one booking', () => {
  const atBoth = () => arrival(5, visit(5, here), lab({ ...here, ticketNo: 3 }));
  beforeEach(() => {
    arrivals = [arrival(5, visit(5), lab())];
  });

  it('is one card, checked in once for the doctor and the lab', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue(atBoth() as never);
    renderDesk();
    expect(await screen.findAllByText('Patient 5')).toHaveLength(1);
    expect(screen.getByText('2 lab tests')).toBeInTheDocument();
    expect(screen.getByText(/10 h fasting/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check in Patient 5' }));
    expect(post).toHaveBeenCalledWith('/front-desk/arrivals/a5/check-in', {}, expect.anything());
    const note = within((await screen.findByText(/is checked in\./)).closest('[role=status]')!);
    expect(note.getByText(/Token 5 in .* queue · Lab ticket 3 for 2 lab tests/)).toBeInTheDocument();
    await userEvent.click(note.getByRole('button', { name: 'Undo' }));
    expect(post).toHaveBeenLastCalledWith(
      '/front-desk/arrivals/a5/undo-check-in',
      { parts: ['visit', 'lab'] },
      expect.anything(),
    );
  });

  it('can be checked in for one part only, and undone alone', async () => {
    const post = vi
      .spyOn(http, 'post')
      .mockResolvedValue(arrival(5, visit(5), lab({ ...here, ticketNo: 3 })) as never);
    renderDesk();
    await userEvent.click(await screen.findByRole('button', { name: 'Check in Patient 5 for the lab only' }));
    expect(post).toHaveBeenCalledWith(
      '/front-desk/arrivals/a5/check-in',
      { parts: ['lab'] },
      expect.anything(),
    );
    const note = within((await screen.findByText(/is checked in\./)).closest('[role=status]')!);
    expect(note.queryByText(/queue/)).not.toBeInTheDocument();
    await userEvent.click(note.getByRole('button', { name: 'Undo' }));
    expect(post).toHaveBeenLastCalledWith(
      '/front-desk/arrivals/a5/undo-check-in',
      { parts: ['lab'] },
      expect.anything(),
    );
  });

  it('takes the money for everything, or for one part', async () => {
    const post = vi
      .spyOn(http, 'post')
      .mockResolvedValue(arrival(5, visit(5), lab({ payment: 'paid' })) as never);
    renderDesk();
    await userEvent.click(await screen.findByRole('button', { name: 'Collect ₹1,400 from Patient 5' }));
    expect(screen.getByRole('button', { name: 'Mark ₹1,400 as paid' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /2 lab tests/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark ₹900 as paid' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/front-desk/arrivals/a5/payment',
        { method: 'cash', parts: ['lab'] },
        expect.anything(),
      ),
    );
    expect(await screen.findByText(/paid ₹900\. ₹500 is still to be paid/)).toBeInTheDocument();
  });

  it('records cash handed back, once confirmed', async () => {
    arrivals = [arrival(5, visit(5), lab(), { refundDue: 400 })];
    const post = vi.spyOn(http, 'post').mockResolvedValue(arrival(5, visit(5), lab()) as never);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderDesk();
    const button = await screen.findByRole('button', { name: 'Give ₹400 back to Patient 5' });
    await userEvent.click(button);
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/got ₹400 back/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/front-desk/arrivals/a5/refund', undefined, expect.anything());
  });
});

it('puts a booking in the list its parts call for', () => {
  const place = (state: DeskArrival['state'], partlyDone: boolean, canCheckIn: boolean) =>
    (['arriving', 'in', 'done'] as const).filter((tab) => inTab(tab, { state, partlyDone, canCheckIn }));
  expect(place('here', false, true)).toEqual(['in']);
  expect(place('expected', false, true)).toEqual(['arriving']);
  // Seen by the doctor; the sample is still to be given today, or only on a later day.
  expect(place('expected', true, true)).toEqual(['arriving']);
  expect(place('expected', true, false)).toEqual(['done']);
  expect(place('cancelled', false, false)).toEqual(['done']);
});

it('searches every list at once', async () => {
  renderDesk();
  await screen.findByText('Patient 1');
  const box = screen.getByRole('searchbox', { name: 'Name, phone or booking ID' });
  await userEvent.type(box, 'apt-0000');
  expect(await screen.findByText('Patient 3')).toBeInTheDocument();
  expect(screen.getByText('Patient 2')).toBeInTheDocument();
  expect(box).toHaveFocus(); // the list changes, the typing goes on
  expect(get).toHaveBeenCalledWith('/front-desk/today', {
    params: { branchId: 'Main', search: 'apt-0000' },
  });
});

it('books a new walk-in: name, doctor, next free time and cash', async () => {
  const post = vi
    .spyOn(http, 'post')
    .mockResolvedValue(arrival(4, visit(4, { ...here, payment: 'paid' })) as never);
  renderDesk();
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
  expect(await screen.findByText(/Token 4 in Dr. Asha Rao's queue. ₹500 received/)).toBeInTheDocument();
});

it('knows a registered patient and their family', async () => {
  patient = { id: 'p1', name: 'Asha Rao', family: [{ id: 'm1', name: 'Mini Rao', relation: 'child' }] };
  const post = vi.spyOn(http, 'post').mockResolvedValue(arrival(4, visit(4, here)) as never);
  renderDesk();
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

it("shows the branch's name in the header, and opens the first branch from /admin/front-desk", async () => {
  renderDesk('');
  expect(await screen.findByRole('heading', { name: 'Front desk — Main' })).toBeInTheDocument();
  expect(screen.getByTestId('address')).toHaveTextContent('/admin/front-desk/Main');
});

it("takes the reception to its own branch's desk when the address is another's", async () => {
  renderDesk('City'); // the server answers with the account's own branch, Main
  expect(await screen.findByText('Patient 1')).toBeInTheDocument();
  expect(screen.getByTestId('address')).toHaveTextContent('/admin/front-desk/Main');
});

it('says what is missing when the account has no branch', async () => {
  get.mockRejectedValue(
    new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Your account has no branch yet.' }),
  );
  renderDesk();
  expect(await screen.findByText(/no branch yet/)).toBeInTheDocument();
});

it('reads a mobile in any spelling, once it is complete', () => {
  expect(completeMobile('98765')).toBeNull();
  expect(completeMobile('098765-43210')).toBe('9876543210');
  expect(completeMobile('+91 98765 43210')).toBe('9876543210');
  expect(completeMobile('+1 (415) 555-0100')).toBe('+14155550100');
});
