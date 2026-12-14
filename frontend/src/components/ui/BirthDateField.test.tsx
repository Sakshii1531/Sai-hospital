import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import { birthDate, orEmpty } from '@/lib/schemas';

import { BirthDateField } from './BirthDateField';

const onBlur = vi.fn();
function Form({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  const error = orEmpty(birthDate).safeParse(value).error?.issues[0]?.message;
  return (
    <>
      <BirthDateField label="Date of birth" value={value} onChange={setValue} onBlur={onBlur} error={error} />
      <output>{value}</output>
    </>
  );
}
const pick = (name: string, option: string) => userEvent.selectOptions(screen.getByLabelText(name), option);

it('builds the date from its parts and asks for the missing ones', async () => {
  render(<Form />);
  expect(screen.getByRole('group', { name: 'Date of birth' })).toBeInTheDocument();
  await pick('Day', '5');
  await pick('Month', 'Mar');
  expect(screen.getByText('Choose the day, month and year')).toBeInTheDocument();
  expect(onBlur).not.toHaveBeenCalled(); // moving between its own dropdowns
  await pick('Year', '2000');
  expect(screen.getByRole('status')).toHaveTextContent('2000-03-05');
  expect(screen.queryByText(/Choose/)).not.toBeInTheDocument();
});

it('offers only days that exist, and can be emptied again', async () => {
  render(<Form initial="2001-01-31" />);
  await pick('Month', 'Feb');
  expect(screen.getByLabelText('Day')).toHaveValue('');
  expect(screen.queryByRole('option', { name: '29' })).not.toBeInTheDocument();
  await pick('Month', 'Month');
  await pick('Year', 'Year');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});
