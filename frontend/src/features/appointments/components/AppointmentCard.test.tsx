import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/api';

import { AppointmentCard } from './AppointmentCard';

const now = new Date().toISOString();
const visit = {
  id: 'a4',
  doctor: { id: 'd', name: 'Dr. Asha Rao' },
  branch: { id: 'b', name: 'Main' },
  department: { id: 'x', name: 'Skin' },
  mode: 'in_person',
  date: hospitalToday(),
  time: '10:00',
  startsAt: now,
  endsAt: now,
  token: 4,
  fee: 500,
  discount: 0,
  paymentStatus: 'paid',
  status: 'checked_in',
} as Appointment;
const queue = {
  appointmentId: 'a4',
  token: 4,
  date: visit.date,
  checkedIn: true,
  slotMinutes: 20,
  updatedAt: now,
};

it('follows the live queue: with the doctor once called in, with a usual end time', async () => {
  vi.spyOn(http, 'get').mockResolvedValue({
    ...queue,
    phase: 'your_turn',
    nowServingToken: 4,
    ahead: 0,
    expectedAt: null,
    startedAt: now,
  } as never);
  renderWithProviders(<AppointmentCard appointment={visit} />);
  expect(await screen.findByText("It's your turn!")).toBeInTheDocument();
  expect(screen.getByText(/Usually takes about 20 min, until around/)).toBeInTheDocument();
  expect(screen.getByText('With doctor')).toBeInTheDocument();
  expect(screen.queryByText('Waiting')).not.toBeInTheDocument();
});

it('shows the visit as completed as soon as the doctor marks it done', async () => {
  vi.spyOn(http, 'get').mockResolvedValue({
    ...queue,
    phase: 'done',
    nowServingToken: null,
    ahead: null,
    expectedAt: null,
    startedAt: null,
    slotMinutes: null,
  } as never);
  renderWithProviders(<AppointmentCard appointment={visit} />);
  expect(await screen.findByText('Completed')).toBeInTheDocument();
});
