import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { useBranchSelection } from '@/features/branches';
import { readBasket } from '@/features/lab-orders';
import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { PrescribedTests } from './PrescribedTests';
import { TestPicker } from './TestPicker';

const cbc = { id: 't1', name: 'Complete Blood Count', code: 'CBC', category: 'Blood', price: 300 };
const prescription = {
  branch: { id: 'b2', name: 'Vijay Nagar' },
  forMember: { id: 'm1', name: 'Ravi', relation: 'child' as const },
  tests: [
    { testId: 't1', name: 'Complete Blood Count', instructions: 'Fasting' },
    { name: 'Special panel', instructions: '' },
  ],
};

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [cbc],
    meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
  } as never);
});

function Arrived() {
  return <p>state {JSON.stringify(useLocation().state)}</p>;
}

it('books the prescribed tests at the branch of the visit, for the same person', async () => {
  renderWithProviders(
    <Routes>
      <Route path="/" element={<PrescribedTests prescription={prescription} bookable />} />
      <Route path="/order-tests" element={<Arrived />} />
    </Routes>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Book this test' }));
  expect(await screen.findByText(/"familyMemberId":"m1"/)).toBeInTheDocument();
  expect(readBasket()).toMatchObject([{ id: 't1' }]);
  expect(useBranchSelection.getState().branchId).toBe('b2');
});

it('offers no booking to the doctor, or for tests the hospital does not do', () => {
  const { unmount } = renderWithProviders(<PrescribedTests prescription={prescription} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  unmount();
  renderWithProviders(
    <PrescribedTests prescription={{ ...prescription, tests: [prescription.tests[1]!] }} bookable />,
  );
  expect(screen.getByText('Special panel')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('links a test picked from the list, and unlinks it when the text is changed', async () => {
  const changed = vi.fn();
  function Picker() {
    const [test, setTest] = useState<{ name: string; testId?: string }>({ name: '' });
    return (
      <TestPicker
        {...test}
        branchId="b2"
        onChange={(t) => {
          changed(t);
          setTest(t);
        }}
      />
    );
  }
  renderWithProviders(<Picker />);
  const input = screen.getByRole('combobox', { name: 'Test' });
  await userEvent.type(input, 'blood');
  await screen.findByRole('option', { name: /Complete Blood Count/ });
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(changed).toHaveBeenLastCalledWith({ name: 'Complete Blood Count', testId: 't1' });
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  await userEvent.type(input, 'x');
  expect(changed).toHaveBeenLastCalledWith({ name: 'Complete Blood Countx' });
});

it("lists the branch's tests as soon as the box is opened, before anything is typed", async () => {
  renderWithProviders(<TestPicker name="" branchId="b2" onChange={vi.fn()} />);
  await userEvent.click(screen.getByRole('combobox', { name: 'Test' }));
  expect(await screen.findByRole('option', { name: /Complete Blood Count/ })).toBeInTheDocument();
  expect(screen.getByText('Tests at this branch')).toBeInTheDocument();
  expect(http.getPage).toHaveBeenCalledWith('/diagnostics/tests', {
    params: { page: 1, limit: 100, isActive: 'true', branchId: 'b2' },
  });
});
