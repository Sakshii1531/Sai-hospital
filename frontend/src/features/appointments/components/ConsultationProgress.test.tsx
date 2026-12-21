import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { ConsultationProgress } from './ConsultationProgress';

const now = Date.parse('2026-12-21T11:00:00Z');
const startedAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

it('runs over calmly, then asks the doctor whether the visit is still going, never closing it', () => {
  const { rerender } = render(
    <ConsultationProgress calledAt={startedAgo(25)} slotMinutes={20} now={now} remind="Dipesh Gurjar" />,
  );
  expect(screen.getByText('5 min over')).toBeInTheDocument();
  expect(screen.queryByText(/Still with/)).not.toBeInTheDocument();

  // Twice the usual length: probably over and not closed.
  rerender(
    <ConsultationProgress calledAt={startedAgo(40)} slotMinutes={20} now={now} remind="Dipesh Gurjar" />,
  );
  expect(screen.getByRole('status')).toHaveTextContent(
    'Still with Dipesh Gurjar? Finish with a prescription, or mark the visit done if it is over.',
  );

  // The front desk's queue screen: the doctor closes visits, not them.
  rerender(<ConsultationProgress calledAt={startedAgo(40)} slotMinutes={20} now={now} />);
  expect(screen.queryByText(/Still with/)).not.toBeInTheDocument();
});
