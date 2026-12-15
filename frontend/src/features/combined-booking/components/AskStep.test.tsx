import { act, render, screen } from '@testing-library/react';
import { FlaskConical } from 'lucide-react';
import { afterEach, expect, it, vi } from 'vitest';

import { AskStep } from './AskStep';

afterEach(() => vi.useRealTimers());

const ask = (held?: { what: string; until: string; note: string }) => (
  <AskStep
    done="Appointment booked!"
    summary={
      <>
        <p>Dr. Asha Rao · City Center Branch</p>
        <p>Tue, 15 Dec, 2:20 PM · ₹500</p>
      </>
    }
    icon={FlaskConical}
    question="Would you also like to book lab tests?"
    hint="Pay for both together."
    yesLabel="Yes, add lab tests"
    noLabel="No, continue to payment"
    onYes={vi.fn()}
    onNo={vi.fn()}
    held={held}
  />
);

it('shows how long the slot is held, counting down, with what the payment confirms', () => {
  vi.useFakeTimers();
  const until = new Date(Date.now() + 10 * 60_000).toISOString();
  render(
    ask({
      what: 'Slot',
      until,
      note: 'Complete online payment to confirm your appointment. (Valid for 2 days from visit date)',
    }),
  );
  expect(
    screen.getByRole('heading', { name: 'Slot held for 10 mins • Payment Pending' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Dr. Asha Rao · City Center Branch')).toBeInTheDocument();
  expect(screen.getByText('Tue, 15 Dec, 2:20 PM · ₹500')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Complete online payment to confirm your appointment. (Valid for 2 days from visit date)',
    ),
  ).toBeInTheDocument();

  act(() => vi.advanceTimersByTime(9 * 60_000 + 15_000));
  expect(screen.getByRole('heading', { name: 'Slot held for 1 min • Payment Pending' })).toBeInTheDocument();
});

it('is a plain "booked" when there is nothing to wait for', () => {
  render(ask());
  expect(screen.getByRole('heading', { name: 'Appointment booked!' })).toBeInTheDocument();
  expect(screen.queryByText(/Payment Pending/)).not.toBeInTheDocument();
});
