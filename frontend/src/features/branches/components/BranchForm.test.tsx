import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';
import type { Branch } from '@/types/api';

import { BranchForm } from './BranchForm';

const branch = {
  id: 'b1',
  name: 'Sai Branch 1',
  code: 'B1',
  address: '12 MG Road',
  city: 'Indore',
  phone: '9876543210',
  latitude: null,
  longitude: null,
  isPrimary: false,
} as Branch;

it('fills both boxes from a Google Maps copy and saves numbers', async () => {
  const patch = vi.spyOn(http, 'patch').mockResolvedValue(branch as never);
  const onDone = vi.fn();
  renderWithProviders(<BranchForm branch={branch} onDone={onDone} />);

  // Half a location is refused
  await userEvent.type(screen.getByLabelText('Latitude'), '22.7');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Enter both, or leave both empty')).toBeInTheDocument();
  expect(patch).not.toHaveBeenCalled();

  await userEvent.click(screen.getByLabelText('Latitude'));
  await userEvent.paste('22.719568, 75.857727');
  await userEvent.click(screen.getByLabelText(/Main branch/));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(patch).toHaveBeenCalledWith(
    '/branches/b1',
    expect.objectContaining({ latitude: 22.719568, longitude: 75.857727, isPrimary: true }),
  );
});
