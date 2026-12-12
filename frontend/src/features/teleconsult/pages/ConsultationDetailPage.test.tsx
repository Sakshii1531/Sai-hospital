import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { ConsultationDetailPage } from './ConsultationDetailPage';

const base = {
  id: 'c1',
  doctor: { id: 'd1', name: 'Dr. Asha' },
  startsAt: '2030-01-01T10:00:00Z',
  endsAt: '2030-01-01T10:20:00Z',
  symptoms: 'Fever',
  attachments: [],
  events: [],
  appointment: { id: 'a1', fee: 500, paymentStatus: 'unpaid' },
};

function Landed() {
  const { pathname, search, state } = useLocation();
  return <p>{`${pathname}${search} ${JSON.stringify(state)}`}</p>;
}
const open = (consultation: object, gateway = 'razorpay') => {
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve(
      (url === '/payments/config'
        ? { onlineEnabled: true, gateway }
        : url.endsWith('/settings')
          ? { enabled: true }
          : { ...base, ...consultation }) as never,
    ),
  );
  renderWithProviders(
    <Routes>
      <Route path="/my-consultations/:id" element={<ConsultationDetailPage />} />
      <Route path="*" element={<Landed />} />
    </Routes>,
    { route: '/my-consultations/c1' },
  );
};

beforeEach(() => vi.restoreAllMocks());

it('keeps an unpaid booking as a draft, whatever the device clock says', async () => {
  // The server says 9 minutes are left; by this device's (wrong) clock the deadline is long past.
  open({
    status: 'awaiting_payment',
    paymentState: 'pending',
    holdExpiresAt: '2020-01-01T00:00:00Z',
    holdSecondsLeft: 540,
  });
  expect(await screen.findByText('Draft · payment pending')).toBeInTheDocument();
  expect(screen.getByText('20 min')).toBeInTheDocument();
  expect(screen.getByText(/^0[89]:\d\d$/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Pay .* and confirm/ })).toBeInTheDocument();
});

const draft = { status: 'awaiting_payment', paymentState: 'pending', holdSecondsLeft: 540 };

it.each(['success', 'failure'])('test mode: mocks a payment %s on the page', async (outcome) => {
  const post = vi
    .spyOn(http, 'post')
    .mockImplementation(() => Promise.resolve({ gateway: 'mock', paymentId: 'p1' } as never));
  open(draft, 'mock');
  await userEvent.click(await screen.findByRole('button', { name: `Mock payment ${outcome}` }));
  await waitFor(() => expect(post).toHaveBeenCalledWith('/payments/mock/p1/complete', { outcome }));
  expect(post).toHaveBeenCalledWith('/payments/checkout', { purpose: 'appointment', referenceId: 'a1' });
});

it('never offers mock payments with the real gateway', async () => {
  open(draft);
  expect(await screen.findByRole('button', { name: /Pay .* and confirm/ })).toBeInTheDocument();
  await waitFor(() => expect(http.get).toHaveBeenCalledWith('/payments/config'));
  expect(screen.queryByText(/Mock payment/)).not.toBeInTheDocument();
});

it('once the slot time has come, asks to join instead of saying it started', async () => {
  const startsAt = new Date(Date.now() - 2 * 60_000).toISOString();
  open({ status: 'scheduled', paymentState: 'paid', startsAt, canJoin: true });
  expect(await screen.findByText(/^Your slot was at .*\. Join now\.$/)).toBeInTheDocument();
  expect(screen.queryByText(/Started/)).not.toBeInTheDocument();
});

it('says the time is up and carries the details to a new slot', async () => {
  open({ status: 'expired', paymentState: 'expired' });
  expect(await screen.findByText('Time is up. Please select another slot')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Pay/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Select another slot' }));
  expect(
    screen.getByText('/book-appointment?type=online&doctorId=d1 {"draft":{"id":"c1","symptoms":"Fever"}}'),
  ).toBeInTheDocument();
});

it('discards it and goes back to the list', async () => {
  const post = vi.spyOn(http, 'post').mockResolvedValue({ discarded: true } as never);
  open({ status: 'expired', paymentState: 'expired' });
  await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(screen.getByText(/^\/my-consultations/)).toBeInTheDocument());
  expect(post.mock.calls[0]?.[0]).toBe('/teleconsult/consultations/c1/discard');
});
