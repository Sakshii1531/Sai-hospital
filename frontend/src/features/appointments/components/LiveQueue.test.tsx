import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { clockTime } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment, QueueStatus } from '@/types/api';

import { AppointmentCard } from './AppointmentCard';

const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const visit = (startsAt: string) =>
  ({
    id: 'a8',
    bookingNo: 'APT-AF108F3B',
    patient: { id: 'p', name: 'Asha Rao', email: '' },
    doctor: { id: 'd1', name: 'Dr. Rohan Mehta' },
    branch: { id: 'b1', name: 'sai branch 1' },
    department: { id: 'x1', name: 'Cardiology' },
    mode: 'in_person',
    date: hospitalToday(),
    time: '17:30',
    startsAt,
    endsAt: startsAt,
    token: 2,
    baseFee: 700,
    fee: 700,
    discount: 0,
    priority: false,
    paymentStatus: 'paid',
    status: 'booked',
    rescheduleCount: 0,
    canReschedule: false,
    bookedBy: 'patient',
    createdAt: startsAt,
  }) as Appointment;

const queue = (o: Partial<QueueStatus>): QueueStatus => ({
  appointmentId: 'a8',
  token: 2,
  date: hospitalToday(),
  phase: 'waiting',
  checkedIn: false,
  checkInBy: null,
  nowServingToken: null,
  ahead: 0,
  expectedAt: null,
  startedAt: null,
  slotMinutes: 30,
  updatedAt: new Date().toISOString(),
  ...o,
});

const answer = (q: QueueStatus) =>
  vi
    .spyOn(http, 'get')
    .mockImplementation(((url: string) =>
      Promise.resolve(url === '/appointments/a8/queue' ? q : [])) as never);

beforeEach(() => vi.restoreAllMocks());

it('gives a late patient the time to check in by, not an estimate that moves with the clock', async () => {
  const startsAt = minutes(-7);
  const checkInBy = minutes(8);
  answer(queue({ checkInBy }));
  renderWithProviders(<AppointmentCard appointment={visit(startsAt)} />);
  expect(await screen.findByText(/Please check in at/)).toHaveTextContent(
    `Your time was ${clockTime(startsAt)}. Please check in at the reception by ${clockTime(checkInBy)} to keep your booking.`,
  );
  expect(screen.getByText(/After that it is marked missed/)).toBeInTheDocument();
  expect(screen.queryByText(/expected around/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Your consultation: about/)).not.toBeInTheDocument();
});

it('before the time: the estimate, and the latest time to check in', async () => {
  const startsAt = minutes(30);
  answer(queue({ checkInBy: minutes(45), expectedAt: startsAt }));
  renderWithProviders(<AppointmentCard appointment={visit(startsAt)} />);
  expect(await screen.findByText(/expected around/)).toBeInTheDocument();
  expect(
    screen.getByText(
      `Check in at the reception when you arrive, by ${clockTime(minutes(45))} at the latest.`,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Please check in at/)).not.toBeInTheDocument();
});

it('shows the visit as missed as soon as the queue says so, before the list reloads', async () => {
  answer(queue({ phase: 'missed' }));
  renderWithProviders(<AppointmentCard appointment={visit(minutes(-30))} />);
  expect(await screen.findByText('Missed')).toBeInTheDocument();
  expect(screen.queryByText('Live queue')).not.toBeInTheDocument();
});

it('says "It\'s your turn" when called in, then that they are with the doctor', async () => {
  const called = { ...visit(minutes(-5)), status: 'checked_in', calledAt: minutes(-1) } as Appointment;
  answer(queue({ phase: 'your_turn', checkedIn: true, startedAt: minutes(-1), slotMinutes: 20 }));
  const { unmount } = renderWithProviders(<AppointmentCard appointment={called} />);
  expect(await screen.findByText("It's your turn!")).toBeInTheDocument();
  expect(screen.getByText('Dr. Rohan Mehta has called you in. Please go in.')).toBeInTheDocument();
  // Already inside: says so at once.
  await userEvent.click(screen.getByRole('button', { name: "I'm in" }));
  expect(screen.getByText("You're with Dr. Rohan Mehta")).toBeInTheDocument();
  expect(screen.queryByText("It's your turn!")).not.toBeInTheDocument();
  unmount();
  sessionStorage.clear();

  vi.restoreAllMocks();
  const started = minutes(-6);
  answer(queue({ phase: 'your_turn', checkedIn: true, startedAt: started, slotMinutes: 20 }));
  renderWithProviders(<AppointmentCard appointment={{ ...called, calledAt: started } as Appointment} />);
  expect(await screen.findByText("You're with Dr. Rohan Mehta")).toBeInTheDocument();
  expect(screen.getByText('Your consultation is in progress.')).toBeInTheDocument();
  expect(
    screen.getByText(
      `Usually takes about 20 min, until around ${clockTime(new Date(Date.parse(started) + 20 * 60_000).toISOString())}`,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText("It's your turn!")).not.toBeInTheDocument();
});
