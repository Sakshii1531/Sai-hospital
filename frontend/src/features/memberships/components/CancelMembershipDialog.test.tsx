import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/render';

import { CancelMembershipDialog } from './CancelMembershipDialog';

const cancel = vi.hoisted(() => vi.fn());
const membership = {
  id: 'm1',
  patient: { id: 'p1', name: 'Asha Rao', email: '' },
  plan: { id: 'g', name: 'Gold Care' },
  soldBy: 'patient',
  freeConsultations: 0,
  freeCheckups: 0,
};
vi.mock('../memberships.api', () => ({
  useMembershipDetails: () => ({
    isSuccess: true,
    isPending: false,
    isError: false,
    data: { membership, usage: [], refundable: 1999, suggestedRefund: 1500, totalSaved: 499 },
  }),
  useCancelMembership: () => ({ mutate: cancel, isPending: false, isError: false }),
}));

describe('cancelling a membership', () => {
  beforeEach(() => cancel.mockReset());

  it('asks for the refund when its box is empty, and takes a typed 0', async () => {
    renderWithProviders(<CancelMembershipDialog membership={membership as never} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText('Reason'), 'Moved away');
    const refund = screen.getByLabelText('Refund (₹)');
    await userEvent.clear(refund);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel membership' }));
    expect(screen.getByText(/Enter an amount from ₹0/)).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();

    await userEvent.type(refund, '0');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel without refund' }));
    expect(cancel.mock.calls[0]![0]).toEqual({ id: 'm1', reason: 'Moved away', refundAmount: 0 });
  });
});
