import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { clockTime } from '@/lib/format';
import { renderWithProviders } from '@/test/render';
import type { Payment, Schemas } from '@/types/api';

import { PaymentResultPage } from './PaymentResultPage';
import { PayPage } from './PayPage';

const holdUntil = new Date(Date.now() + 14 * 60_000).toISOString();
const item = {
  purpose: 'appointment',
  referenceId: 'a1',
  description: 'Consultation · Dr. Rohan Mehta · 16 Dec 2026',
  amount: 700,
  payable: true,
} as Schemas['Payable'];

let payable: Schemas['Payable'];
let onlineEnabled: boolean;
let payment: Payment | undefined;

beforeEach(() => {
  vi.restoreAllMocks();
  onlineEnabled = true;
  payment = undefined;
  vi.spyOn(http, 'get').mockImplementation(((url: string) =>
    Promise.resolve(
      url === '/payments/config'
        ? { onlineEnabled, gateway: onlineEnabled ? 'mock' : null }
        : url === '/payments/payable'
          ? payable
          : payment,
    )) as never);
});

const renderPay = () =>
  renderWithProviders(
    <Routes>
      <Route path="/pay/:purpose/:referenceId" element={<PayPage />} />
    </Routes>,
    { route: '/pay/appointment/a1' },
  );

it('asks for an app booking to be paid online by the time it is held, with no "pay at the hospital"', async () => {
  payable = { ...item, onlineOnly: true, holdUntil };
  renderPay();
  expect(
    await screen.findByRole('heading', { name: `Pay by ${clockTime(holdUntil)} to confirm your booking` }),
  ).toBeInTheDocument();
  expect(screen.getByText(/If it isn.t paid by then, the booking is released/)).toBeInTheDocument();
  expect(screen.getByText(/^\d+:\d\d left$/)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Pay ₹700 now' })).toBeInTheDocument();
  expect(screen.queryByText(/Pay at the hospital/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/reception/i)).not.toBeInTheDocument();
});

it('says a booking made before can also be paid at the reception, without offering it as a choice', async () => {
  payable = { ...item }; // confirmed and unpaid: booked before payment came first
  renderPay();
  expect(await screen.findByRole('button', { name: 'Pay ₹700 now' })).toBeInTheDocument();
  expect(
    screen.getByText('Already confirmed. You can also pay at the reception when you arrive for your visit.'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Pay at the hospital/i })).not.toBeInTheDocument();
  expect(screen.queryByText(/to confirm your booking/)).not.toBeInTheDocument();
});

const combined = (visit: boolean, lab: boolean) =>
  ({
    purpose: 'combined',
    referenceId: 'b1',
    description: 'Consultation · Dr. Asha Rao + Lab order LAB-1 · 1 test',
    amount: 850,
    payable: false,
    released: true,
    reason:
      'The time you picked was released because the payment was not completed in time. Please book again.',
    parts: [
      { purpose: 'appointment', referenceId: 'a1', description: 'Consultation', amount: 500, payable: visit },
      { purpose: 'lab_order', referenceId: 'l1', description: 'Lab order', amount: 350, payable: lab },
    ],
  }) as Schemas['Payable'];

it('says plainly when a booking was let go for not being paid in time, and offers to book again', async () => {
  payable = combined(false, false);
  renderPay();
  expect(await screen.findByRole('heading', { name: 'Time to pay ran out' })).toBeInTheDocument();
  expect(
    screen.getByText("This booking wasn't paid in time, so it was released. No money was taken."),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/book-appointment');
  expect(screen.queryByRole('button', { name: /Pay ₹/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Pay ₹/ })).not.toBeInTheDocument();
});

it('names the part of a bill that was let go before offering to pay for the rest alone', async () => {
  payable = combined(false, true);
  renderPay();
  expect(
    await screen.findByText(
      "The appointment was released because it wasn't paid in time. No money was taken for it.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pay ₹350 for the lab order only' })).toHaveAttribute(
    'href',
    '/pay/lab_order/l1',
  );
  expect(screen.getByRole('link', { name: 'Book again' })).toBeInTheDocument();
});

it('cannot confirm an app booking while online payment is off', async () => {
  onlineEnabled = false;
  payable = { ...item, onlineOnly: true, holdUntil };
  renderPay();
  expect(
    await screen.findByText(/Online payment is not available right now, so this booking can.t be confirmed/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Pay ₹700/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Pay at the hospital/i)).not.toBeInTheDocument();
});

it('after a payment that did not go through: try again, with the time still held, and no "pay at the hospital"', async () => {
  payable = { ...item, onlineOnly: true, holdUntil };
  payment = {
    id: 'pay1',
    purpose: 'appointment',
    referenceId: 'a1',
    description: item.description,
    amount: 700,
    status: 'failed',
  } as Payment;
  renderWithProviders(
    <Routes>
      <Route path="/payments/:paymentId" element={<PaymentResultPage />} />
    </Routes>,
    { route: '/payments/pay1' },
  );
  expect(await screen.findByText('Payment failed')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/pay/appointment/a1');
  expect(
    await screen.findByText(`Your booking is held until ${clockTime(holdUntil)}. Pay by then to confirm it.`),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View my appointments' })).toHaveAttribute(
    'href',
    '/my-appointments',
  );
  expect(screen.queryByText(/Pay at the hospital/i)).not.toBeInTheDocument();
});
