import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment, CombinedBooking, LabOrder } from '@/types/api';

import { MyAppointmentsPage } from '../../appointments/pages/MyAppointmentsPage';
import { AddTestsPage } from './AddTestsPage';
import { BookingPage } from './BookingPage';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn(() => Promise.resolve()) }));

const tomorrow = addDays(hospitalToday(), 1);
const startsAt = `${tomorrow}T04:30:00.000Z`;
const visit = (o: Partial<Appointment> = {}) =>
  ({
    id: 'a1',
    bookingNo: 'APT-11111111',
    combinedBookingId: 'b1',
    patient: { id: 'p', name: 'Asha Rao', email: '' },
    doctor: { id: 'd1', name: 'Dr. Meera Iyer' },
    branch: { id: 'm', name: 'Main' },
    department: { id: 'x1', name: 'Skin' },
    mode: 'in_person',
    date: tomorrow,
    time: '10:00',
    startsAt,
    endsAt: startsAt,
    token: 6,
    baseFee: 500,
    fee: 500,
    discount: 0,
    priority: false,
    paymentStatus: 'paid',
    status: 'booked',
    canReschedule: true,
    rescheduleCount: 0,
    ...o,
  }) as Appointment;
const test = (testId: string, name: string, price: number) => ({
  testId,
  name,
  code: testId,
  category: 'Blood',
  price,
  turnaroundHours: 24,
});
const order = (o: Partial<LabOrder> = {}) =>
  ({
    id: 'l1',
    orderNo: 'LAB-1',
    combinedBookingId: 'b1',
    branch: { id: 'm', name: 'Main' },
    items: [{ ...test('t1', 'Lipid profile', 600), fastingHours: 10 }, test('t2', 'Thyroid', 400)],
    subtotal: 1000,
    discount: 0,
    total: 1000,
    date: tomorrow,
    status: 'ordered',
    paymentStatus: 'paid',
    reports: [],
    reportsLocked: false,
    ...o,
  }) as LabOrder;
const yes = (refund: number) => ({ allowed: true, refund });
const no = { allowed: false, refund: 0, reason: 'The sample is already taken' };
const booking = (o: Partial<CombinedBooking> = {}): CombinedBooking => ({
  id: 'b1',
  bookingNo: 'BK-7KQ2XABC',
  doctorAt: 'hospital',
  testsAt: 'lab',
  status: 'upcoming',
  branch: { id: 'm', name: 'Main' },
  appointment: visit(),
  labOrder: order(),
  cancel: { appointment: yes(500), labOrder: yes(1000), tests: { t1: yes(600), t2: yes(400) } },
  money: {
    total: 1500,
    paid: 1500,
    refunded: 0,
    refundPending: 0,
    due: 0,
    invoices: [{ paymentId: 'pay1', receiptNo: 'INV/26-27/0001' }],
    refunds: [],
  },
  createdAt: startsAt,
  ...o,
});

let current: CombinedBooking;
const post = vi.fn();
const where: { at?: string; state?: unknown } = {};
function Where() {
  const { pathname, state } = useLocation();
  Object.assign(where, { at: pathname, state });
  return null;
}
const render = (route = '/my-bookings/b1') =>
  renderWithProviders(
    <>
      <Where />
      <Routes>
        <Route path="/my-bookings/:id" element={<BookingPage />} />
        <Route path="/book-appointment/:appointmentId/tests" element={<AddTestsPage />} />
        <Route path="/my-appointments" element={<MyAppointmentsPage />} />
        <Route path="*" element={null} />
      </Routes>
    </>,
    { route },
  );

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  current = booking();
  vi.spyOn(http, 'get').mockImplementation((url: string) =>
    url === '/bookings/b1'
      ? Promise.resolve(current as never)
      : url === '/appointments/a9'
        ? Promise.resolve(visit({ id: 'a9', combinedBookingId: undefined, paymentStatus: 'unpaid' }) as never)
        : Promise.resolve([] as never),
  );
  post.mockReset().mockResolvedValue({});
  vi.spyOn(http, 'post').mockImplementation(post);
});
const part = (name: string) => within(screen.getByRole('region', { name }));

describe('the booking page', () => {
  it('shows the doctor visit and each lab test with its own status', async () => {
    render();
    expect(await screen.findByText('BK-7KQ2XABC')).toBeInTheDocument();
    const doctor = part('Doctor consultation');
    expect(doctor.getByText('Dr. Meera Iyer')).toBeInTheDocument();
    expect(doctor.getByText('Main')).toBeInTheDocument();
    expect(doctor.getByText('Booked')).toBeInTheDocument();
    const tests = within(part('Lab tests').getByRole('list', { name: 'Tests' }));
    expect(tests.getAllByText('Ordered')).toHaveLength(2);
    expect(tests.getAllByText(/Report in about 1 day after the sample/)).toHaveLength(2);
    expect(screen.getByText(/Don't eat for 10 hours/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Show the QR code/ }));
    expect(screen.getByTitle('QR code of booking BK-7KQ2XABC')).toBeInTheDocument();
  });

  it('cancels one test only, after showing what stays and what comes back', async () => {
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel Lipid profile' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Cancel this test?' }));
    expect(dialog.getByText(/1 lab test and everything else stay booked/)).toBeInTheDocument();
    expect(dialog.getByText('₹600')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    const left = order({ total: 400 });
    left.items[0] = { ...left.items[0]!, cancelledAt: startsAt, refundAmount: 600 };
    current = booking({
      labOrder: left,
      money: {
        ...booking().money,
        total: 900,
        refundPending: 600,
        refunds: [
          {
            id: 'r1',
            paymentId: 'pay1',
            purpose: 'lab_order',
            referenceId: 'l1',
            amount: 600,
            label: 'Lipid profile (cancelled)',
            status: 'processing',
            method: 'online',
            createdAt: startsAt,
          },
        ],
      },
    });
    await userEvent.click(dialog.getByRole('button', { name: 'Yes, cancel' }));
    expect(post).toHaveBeenCalledWith('/diagnostics/orders/l1/tests/t1/cancel', {});
    expect(
      await screen.findByText(/Lipid profile was cancelled. ₹600 is being refunded/),
    ).toBeInTheDocument();
    expect(await screen.findByText('Cancelled · ₹600 refund')).toBeInTheDocument();
    expect(screen.getByText('On its way to your account')).toBeInTheDocument();
    expect(part('Doctor consultation').getByText('Booked')).toBeInTheDocument();
  });

  it('cancels the doctor visit only', async () => {
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel visit' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Cancel the doctor visit?' }));
    expect(dialog.getByText(/Your lab tests stay booked/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Yes, cancel' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/appointments/a1/cancel', { reason: undefined }));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('says why a cancel did not work, and keeps the booking', async () => {
    post.mockRejectedValue(new Error('The sample is already taken'));
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel Thyroid' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Cancel this test?' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Yes, cancel' }));
    expect(await dialog.findByRole('alert')).toBeInTheDocument();
  });

  it('visit done first: prescription to open, sample still to be given', async () => {
    current = booking({
      status: 'partly_done',
      appointment: visit({ status: 'completed', hasPrescription: true, canReschedule: false }),
      cancel: { ...booking().cancel, appointment: no },
    });
    render();
    expect(await screen.findByText(/Your lab sample is still to be given/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View prescription' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download prescription' }));
    expect(downloadFile).toHaveBeenCalledWith('/visits/a1/prescription.pdf', 'prescription.pdf');
    expect(screen.queryByRole('button', { name: 'Cancel visit' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel Thyroid' })).toBeInTheDocument();
  });

  it('lab first: sample collected with the expected time, the visit can still be moved', async () => {
    const due = new Date(Date.now() + 86_400_000).toISOString();
    const collected = order({ status: 'sample_collected', sampleCollectedAt: new Date().toISOString() });
    collected.items = collected.items.map((i) => ({ ...i, reportExpectedAt: due }));
    current = booking({
      status: 'in_progress',
      labOrder: collected,
      cancel: { appointment: yes(500), labOrder: no, tests: { t1: no, t2: no } },
    });
    render();
    const tests = within(await screen.findByRole('list', { name: 'Tests' }));
    expect(tests.getAllByText('Sample collected')).toHaveLength(2);
    expect(tests.getAllByText(/Report expected by/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^Cancel (Thyroid|all)/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeInTheDocument();
  });

  it('says when the doctor visit was let go for not being paid in time, and offers the same doctor again', async () => {
    current = booking({
      appointment: visit({
        status: 'cancelled',
        paymentStatus: 'unpaid',
        canReschedule: false,
        cancelReason: 'Payment not completed in time',
      }),
    });
    render();
    await screen.findByText('BK-7KQ2XABC');
    const doctor = part('Doctor consultation');
    expect(
      await doctor.findByText(
        /This visit was released because it wasn.t paid in time. No money was taken for it./,
      ),
    ).toBeInTheDocument();
    expect(doctor.getByRole('link', { name: 'Book Dr. Meera Iyer again' })).toHaveAttribute(
      'href',
      '/book-appointment?branchId=m&departmentId=x1&doctorId=d1',
    );
  });

  it('report ready: downloads it, or asks for the payment first', async () => {
    const ready = { status: 'report_ready' as const };
    current = booking({ labOrder: order({ ...ready, reportsLocked: true, paymentStatus: 'unpaid' }) });
    const { unmount } = render();
    expect(await screen.findByText(/Pay for the tests below to open it/)).toBeInTheDocument();
    unmount();

    current = booking({
      labOrder: order({
        ...ready,
        reports: [
          { id: 'f1', fileName: 'lipid.pdf', mimeType: 'application/pdf', size: 9, uploadedAt: startsAt },
        ],
      }),
    });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Download report lipid.pdf' }));
    expect(downloadFile).toHaveBeenCalledWith('/diagnostics/orders/l1/reports/f1/file', 'lipid.pdf');
  });

  it('pays for both parts with one bill', async () => {
    current = booking({
      appointment: visit({ paymentStatus: 'unpaid' }),
      labOrder: order({ paymentStatus: 'unpaid' }),
      money: { ...booking().money, paid: 0, due: 1500, invoices: [] },
    });
    post.mockResolvedValue({ id: 'bill1' });
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'Pay ₹1,500' }));
    await waitFor(() => expect(where.at).toBe('/pay/combined/bill1'));
    expect(where.state).toEqual({ back: '/my-bookings/b1' });
  });

  it('a home visit with a home collection: each opens its own page, both paid in one bill', async () => {
    current = booking({
      doctorAt: 'home',
      testsAt: 'home',
      appointment: visit({ mode: 'home_visit', paymentStatus: 'unpaid' }),
      homeVisit: {
        id: 'hv1',
        visitNo: 'HV-1',
        status: 'pending_payment',
        date: tomorrow,
        time: '10:00',
        total: 900,
        paymentStatus: 'unpaid',
        holdExpiresAt: addDays(hospitalToday(), 1) + 'T10:00:00.000Z',
      },
      labOrder: undefined,
      homeCollection: {
        id: 'hc1',
        bookingNo: 'HC-1',
        status: 'pending_payment',
        date: tomorrow,
        slotStart: '08:00',
        slotEnd: '09:00',
        tests: [{ id: 't1', name: 'CBC' }],
        address: '12 MG Road, Pune, 411001',
        total: 450,
        paymentStatus: 'unpaid',
      },
      cancel: { appointment: no, tests: {} },
      money: { ...booking().money, total: 1350, paid: 0, due: 1350, invoices: [] },
    });
    post.mockResolvedValue({ id: 'bill2' });
    render();
    expect(await screen.findByText('BK-7KQ2XABC')).toBeInTheDocument();
    expect(part('Doctor home visit').getByRole('link', { name: 'Open home visit' })).toHaveAttribute(
      'href',
      '/my-home-visits/hv1',
    );
    expect(
      part('Home sample collection').getByRole('link', { name: 'Open home collection' }),
    ).toHaveAttribute('href', '/my-home-collections/hc1');
    expect(part('Home sample collection').getByText('12 MG Road, Pune, 411001')).toBeInTheDocument();
    // Nothing is paid at the hospital desk for these.
    expect(screen.queryByText(/pay at the reception/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Pay ₹1,350' }));
    await waitFor(() => expect(where.at).toBe('/pay/combined/bill2'));
    expect(post).toHaveBeenCalledWith('/payments/bills', {
      items: [
        { purpose: 'home_visit', referenceId: 'hv1' },
        { purpose: 'home_collection', referenceId: 'hc1' },
      ],
    });
  });
});

it('adding tests to a visit makes one booking of the two', async () => {
  vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [{ id: 't1', name: 'Lipid profile', category: 'Blood', price: 600, turnaroundHours: 24 }],
    meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
  } as never);
  post.mockImplementation((url: string) =>
    url === '/bookings'
      ? Promise.resolve(booking({ labOrder: order({ paymentStatus: 'unpaid' }) }))
      : Promise.resolve({ id: 'bill1' }),
  );
  render('/book-appointment/a9/tests');
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add lab tests' }));
  await userEvent.click(await screen.findByRole('button', { name: /Lipid profile/ }));
  await userEvent.click(screen.getByRole('button', { name: 'See total bill' }));
  await waitFor(() => expect(where.at).toBe('/pay/combined/bill1'));
  expect(post).toHaveBeenCalledWith('/bookings', {
    appointmentId: 'a9',
    branchId: 'm',
    lab: { testIds: ['t1'], date: tomorrow },
  });
});

it('says on the card what was paid for, and what was not charged', async () => {
  const partly = booking({
    status: 'partly_cancelled',
    appointment: visit({ status: 'cancelled', paymentStatus: 'unpaid', canReschedule: false }),
    labOrder: order({ total: 350 }),
  });
  vi.spyOn(http, 'getPage').mockImplementation(
    (url: string) =>
      Promise.resolve({
        items:
          url === '/bookings/mine'
            ? [{ ...partly, money: { ...partly.money, due: 0, refundPending: 0 } }]
            : [],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      }) as never,
  );
  render('/my-appointments');
  expect(await screen.findByText('Partly cancelled')).toBeInTheDocument();
  expect(screen.getByLabelText('Payment')).toHaveTextContent('Doctor visit not charged·Lab tests ₹350 paid');
});

it('keeps a half-done booking on top of the upcoming appointments', async () => {
  const getPage = vi.spyOn(http, 'getPage').mockImplementation(
    (url: string) =>
      Promise.resolve({
        items: url === '/bookings/mine' ? [booking({ status: 'partly_done' })] : [],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      }) as never,
  );
  render('/my-appointments');
  expect(await screen.findByText('Partly done')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Doctor visit + lab tests' })).toHaveAttribute(
    'href',
    '/my-bookings/b1',
  );
  expect(screen.queryByText('No upcoming appointments')).not.toBeInTheDocument();
  expect(getPage).toHaveBeenCalledWith('/appointments/mine', {
    params: { page: 1, limit: 10, scope: 'upcoming', standalone: 'true' },
  });
});
