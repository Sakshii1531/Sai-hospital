import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { HomeSearch } from './HomeSearch';

const catalogue: Record<string, Array<{ id: string; name: string } & Record<string, unknown>>> = {
  '/branches': [{ id: 'b1', name: 'Main Branch', isActive: true }],
  '/departments': [{ id: 'd1', name: 'Cardiology' }],
  '/doctors': [{ id: 'doc1', name: 'Dr. Cara Rao', department: { id: 'd1', name: 'Cardiology' } }],
  '/diagnostics/tests': [{ id: 't1', name: 'Blood Sugar', category: 'Pathology' }],
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(http, 'getPage').mockImplementation(((url: string, config: { params: { search?: string } }) => {
    const search = (config.params.search ?? '').toLowerCase();
    const items = (catalogue[url] ?? []).filter((i) => i.name.toLowerCase().includes(search));
    return Promise.resolve({ items, meta: { page: 1, limit: 4, total: items.length, totalPages: 1 } });
  }) as never);
});

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}
const show = () =>
  renderWithProviders(
    <>
      <HomeSearch />
      <Where />
    </>,
  );
const box = () => screen.getByRole('searchbox', { name: /Search doctors/ });
const where = () => screen.getByTestId('where');

it('suggests specialities and doctors while typing', async () => {
  show();
  await userEvent.type(box(), 'car');
  expect(await screen.findByRole('link', { name: 'Cardiology' })).toHaveAttribute(
    'href',
    '/doctors?departmentId=d1',
  );
  expect(screen.getByRole('link', { name: /Dr\. Cara Rao/ })).toBeInTheDocument();
  expect(screen.queryByText('Lab tests')).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('link', { name: 'Cardiology' })).not.toBeInTheDocument();
});

it('opens the doctors found on Enter, without waiting for the suggestions', async () => {
  show();
  await userEvent.type(box(), 'cara{Enter}');
  await vi.waitFor(() => expect(where()).toHaveTextContent('/doctors?search=cara'));
});

it('opens the lab tests when only those match', async () => {
  show();
  await userEvent.type(box(), 'blood{Enter}');
  await vi.waitFor(() => expect(where()).toHaveTextContent('/tests?search=blood'));
});

it('says so when nothing matches', async () => {
  show();
  await userEvent.type(box(), 'zzz');
  expect(await screen.findByText('Nothing found for “zzz”.')).toBeInTheDocument();
});
