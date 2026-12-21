import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { addDays, hospitalToday } from '@/lib/hospital-date';

import { BirthDateField } from './BirthDateField';

function Form({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <BirthDateField label="Date of birth" value={value} onChange={setValue} />
      <output>{value}</output>
    </>
  );
}
const open = () => userEvent.click(screen.getByRole('button', { name: /^Date of birth/ }));

it('picks a birthday by year, month and day, and can be emptied again', async () => {
  render(<Form />);
  await open();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2000');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'Mar');
  await userEvent.click(screen.getByRole('button', { name: /\b5 March 2000/ }));
  expect(screen.getByRole('status')).toHaveTextContent('2000-03-05');
  expect(screen.getByRole('button', { name: 'Date of birth 5 Mar 2000' })).toHaveFocus();

  await open();
  await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

it('opens on the year known from an age, and offers no future day', async () => {
  const { unmount } = render(<Form initial="1990--" />);
  expect(screen.getByRole('button', { name: 'Date of birth 1990: choose the day' })).toBeInTheDocument();
  await open();
  expect(screen.getByRole('combobox', { name: 'Year' })).toHaveValue('1990');
  unmount();

  const today = hospitalToday();
  render(<Form initial={today} />);
  await open();
  expect(document.querySelector(`[data-date="${today}"]`)).toBeEnabled();
  expect(document.querySelector(`[data-date="${addDays(today, 1)}"]:enabled`)).toBeNull();
  expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
});

it('moves a chosen date with the month and year dropdowns, keeping the calendar open', async () => {
  render(<Form initial="1996-01-31" />);
  await open();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'Jul');
  expect(screen.getByRole('status')).toHaveTextContent('1996-07-31');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Year' }), '2002');
  expect(screen.getByRole('status')).toHaveTextContent('2002-07-31');
  // A shorter month takes its last day.
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'Feb');
  expect(screen.getByRole('status')).toHaveTextContent('2002-02-28');
  expect(screen.getByRole('combobox', { name: 'Year' })).toBeInTheDocument();
});
