import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { useBranchSelection, useSelectedBranch } from '../selection';
import { BranchPill } from './BranchPill';

const near = {
  id: 'b1',
  name: 'City Center Branch',
  address: '12 MG Road',
  city: 'Indore',
  timings: 'Mon–Sat, 8 AM – 9 PM',
  latitude: 22.72,
  longitude: 75.86,
};
const far = {
  ...near,
  id: 'b2',
  name: 'Airport Branch',
  address: 'Airport Road',
  timings: undefined,
  latitude: 22.8,
};

function Pill() {
  return <BranchPill selection={useSelectedBranch()} />;
}
const listBranches = (...items: object[]) =>
  vi
    .spyOn(http, 'getPage')
    .mockResolvedValue({ items, meta: { page: 1, limit: 100, total: items.length, totalPages: 1 } });

beforeEach(() => {
  // jsdom has no modal dialogs: opening one only sets its attribute.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  useBranchSelection.setState({
    branchId: null,
    chosen: false,
    position: { latitude: 22.7, longitude: 75.86 },
    location: 'known',
  });
});

it('shows the nearest branch and switches to another in one tap', async () => {
  listBranches(far, near);
  renderWithProviders(<Pill />);
  const pill = await screen.findByRole('button', { name: /City Center Branch/ });
  expect(pill).toHaveTextContent('(Nearest • 2.2 km)');

  await userEvent.click(pill);
  expect(screen.getByText('12 MG Road, Indore')).toBeInTheDocument();
  expect(screen.getByText('Mon–Sat, 8 AM – 9 PM')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Airport Branch.*11 km/ }));

  expect(screen.queryByText('12 MG Road, Indore')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Airport Branch/ })).toHaveTextContent('(11 km)');
  expect(useBranchSelection.getState()).toMatchObject({ branchId: 'b2', chosen: true });
});

it('leaves out distances while the branches have no location', async () => {
  const unplaced = { latitude: null, longitude: null };
  listBranches({ ...near, ...unplaced }, { ...far, ...unplaced });
  renderWithProviders(<Pill />);
  const pill = await screen.findByRole('button', { name: /City Center Branch/ });
  expect(pill).not.toHaveTextContent(/km|Nearest/);
  await userEvent.click(pill);
  expect(screen.queryByText(/nearest to me/)).not.toBeInTheDocument();
});

it('is hidden when there is a single branch', async () => {
  const list = listBranches(near);
  const { container } = renderWithProviders(<Pill />);
  await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  expect(list).toHaveBeenCalled();
});
