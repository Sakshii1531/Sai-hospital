import { useMutation } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes, useLocation } from 'react-router';

import { renderWithProviders } from '@/test/render';

import { useContinueToBill, type BillItem } from './use-continue-to-bill';

const createBill = vi.fn();
vi.mock('@/features/payments', () => ({
  payPath: (purpose: string, id: string) => `/pay/${purpose}/${id}`,
  useCreateBill: () =>
    useMutation({ mutationFn: (body: unknown) => createBill(body) as Promise<{ id: string }> }),
}));

function Where() {
  const location = useLocation();
  return (
    <p>
      at {location.pathname} {JSON.stringify(location.state)}
    </p>
  );
}

function Step({ items }: { items: BillItem[] }) {
  const bill = useContinueToBill({ to: '/my-appointments', state: { booked: true } }, 'Appointment booked!');
  return (
    <button type="button" onClick={() => bill.go(items)}>
      continue
    </button>
  );
}

const visit = (due: boolean): BillItem => ({ purpose: 'appointment', referenceId: 'a1', due });
const tests = (due: boolean): BillItem => ({ purpose: 'lab_order', referenceId: 'l1', due });

async function run(items: BillItem[]) {
  renderWithProviders(
    <Routes>
      <Route path="/step" element={<Step items={items} />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    { route: '/step' },
  );
  await userEvent.click(screen.getByRole('button', { name: 'continue' }));
}

describe('useContinueToBill', () => {
  beforeEach(() => createBill.mockReset());

  it('bills a visit and tests together, as one payment', async () => {
    createBill.mockResolvedValue({ id: 'b1' });
    await run([visit(true), tests(true)]);
    expect(await screen.findByText(/at \/pay\/combined\/b1/)).toHaveTextContent('Appointment booked!');
    expect(createBill).toHaveBeenCalledWith({
      items: [
        { purpose: 'appointment', referenceId: 'a1' },
        { purpose: 'lab_order', referenceId: 'l1' },
      ],
    });
  });

  it('goes to the one bill left when the other item is free', async () => {
    await run([visit(false), tests(true)]);
    expect(await screen.findByText(/at \/pay\/lab_order\/l1/)).toBeInTheDocument();
    expect(createBill).not.toHaveBeenCalled();
  });

  it('skips paying when nothing is due', async () => {
    await run([visit(false)]);
    expect(await screen.findByText(/at \/my-appointments/)).toHaveTextContent('"booked":true');
  });
});
