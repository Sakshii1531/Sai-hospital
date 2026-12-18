import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { addMonths, monthWeeks } from '@/lib/calendar';

import { DatePicker } from './DatePicker';

function Filter({ initial = '', min, max }: { initial?: string; min?: string; max?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DatePicker label="Date" value={value} onChange={setValue} min={min} max={max} clearable />
      <button type="button">Elsewhere</button>
      <output>{value}</output>
    </>
  );
}
const trigger = () => screen.getByRole('button', { name: /^Date/ });

it('opens a month of days, only those in range, and closes on a pick', async () => {
  render(<Filter initial="2026-12-18" min="2026-12-18" max="2027-01-05" />);
  await userEvent.click(trigger());
  expect(screen.getByText('December 2026')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /17 December 2026/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
  expect(screen.getByRole('button', { name: /\b6 January 2027/ })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: /\b4 January 2027/ }));
  expect(screen.getByRole('status')).toHaveTextContent('2027-01-04');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger()).toHaveAccessibleName('Date: 4 Jan 2027');
});

it('works from the keyboard, and Esc closes it unchanged', async () => {
  render(<Filter initial="2026-12-31" />);
  trigger().focus();
  await userEvent.keyboard('{Enter}{ArrowRight}{ArrowDown}');
  expect(screen.getByRole('button', { name: /\b8 January 2027/ })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger()).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('2026-12-31');

  await userEvent.keyboard('{Enter}{PageUp}{Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('2026-11-30');
});

it('closes on a click elsewhere, and ignores a nonsense date from a link', async () => {
  render(<Filter initial="soon" />);
  expect(trigger()).toHaveTextContent('Any date');
  await userEvent.click(trigger());
  expect(screen.getByRole('dialog', { name: 'Date' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('lays out months by week, and steps months without skipping short ones', () => {
  const weeks = monthWeeks('2026-12-18');
  expect(weeks).toHaveLength(6);
  expect([weeks[0]![0], weeks[0]![2], weeks[5]![6]]).toEqual(['2026-11-29', '2026-12-01', '2027-01-09']);
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  expect(addMonths('2027-01-31', -1)).toBe('2026-12-31');
  expect(addMonths('2028-02-29', -12)).toBe('2027-02-28');
});
