import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';

import { SlotPicker } from './SlotPicker';

const today = hospitalToday();
const tomorrow = addDays(today, 1);
const slot = (bookable: boolean, reason?: string) => ({
  start: '17:00',
  end: '18:00',
  capacity: 2,
  booked: 0,
  available: bookable ? 2 : 0,
  bookable,
  ...(reason && { reason }),
});

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(http, 'get').mockImplementation(((_url: string, opts: { params: { date: string } }) =>
    Promise.resolve({
      date: opts.params.date,
      slots: [opts.params.date === today ? slot(false, 'Too soon to book') : slot(true)],
    })) as never);
});

function Picker() {
  const [value, setValue] = useState({ date: '', slotStart: '' });
  return <SlotPicker pincode="411001" days={7} {...value} onChange={setValue} />;
}

it('skips today once its times are over, and still lets the patient look at today', async () => {
  renderWithProviders(<Picker />);
  expect(await screen.findByRole('radio', { name: /5 PM – 6 PM/ })).toBeEnabled();
  const day = (date: string) => document.querySelector(`[data-date="${date}"]`)!;
  expect(day(tomorrow).parentElement).toHaveAttribute('aria-selected', 'true');
  expect(day(addDays(today, -1)) ?? { disabled: true }).toHaveProperty('disabled', true);

  // On the last of a month the calendar has moved on, and today is among the days before it.
  await userEvent.click(day(today));
  expect(await screen.findByText(/Today's collection times are over/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Next day' }));
  expect(await screen.findByRole('radio', { name: /5 PM – 6 PM/ })).toBeEnabled();
});
