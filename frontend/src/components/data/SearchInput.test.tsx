import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SearchInput } from './SearchInput';

const reported = vi.fn();
function Page() {
  const [value, setValue] = useState('');
  return (
    <>
      <SearchInput
        value={value}
        onChange={(text) => {
          reported(text);
          setValue(text);
        }}
      />
      <button onClick={() => setValue('BK-7KQ2XABC')}>scan</button>
      <button onClick={() => setValue('')}>clear</button>
    </>
  );
}
const box = () => screen.getByRole('searchbox');
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  reported.mockReset();
  render(<Page />);
});
afterEach(() => {
  vi.useRealTimers();
});

it('reports once the typing pauses', () => {
  type('as');
  wait(100);
  type('asha ');
  wait(300);
  expect(reported.mock.calls).toEqual([['asha']]);
});

it('shows and keeps a search set from outside, even the same one twice', () => {
  for (const before of ['', 'typed', '']) {
    type(before);
    wait(300);
    fireEvent.click(screen.getByText('scan'));
    wait(1000);
    expect(box()).toHaveValue('BK-7KQ2XABC');
    expect(reported).not.toHaveBeenLastCalledWith('BK-7KQ2XABC');
  }
  fireEvent.click(screen.getByText('clear'));
  wait(1000);
  expect(box()).toHaveValue('');
});
