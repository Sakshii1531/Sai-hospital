import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { SiteLabTestsPage } from './SiteLabTestsPage';

type Params = Record<string, unknown>;
let asked: Params[];
const test = {
  id: 't1',
  name: 'Complete Blood Count',
  code: 'CBC',
  category: 'Pathology',
  homeCollection: true,
  turnaroundHours: 24,
  price: 300,
  branches: [],
  isPackage: false,
  featured: false,
  isActive: true,
};

beforeEach(() => {
  vi.restoreAllMocks();
  asked = [];
  vi.spyOn(http, 'get').mockResolvedValue(['Pathology'] as never);
  vi.spyOn(http, 'getPage').mockImplementation(((url: string, config: { params: Params }) => {
    const { params } = config;
    if (url === '/diagnostics/tests' && params.kind !== 'package') asked.push(params);
    const items =
      url === '/branches'
        ? [{ id: 'b2', name: 'East Branch', isActive: true }]
        : params.kind === 'package' || params.fasting === 'true'
          ? []
          : [test];
    return Promise.resolve({ items, meta: { page: 1, limit: 12, total: items.length, totalPages: 1 } });
  }) as never);
});
const select = (name: string, option: string) =>
  userEvent.selectOptions(screen.getByRole('combobox', { name }), option);
const last = () => asked.at(-1);

it('filters and sorts the branch’s tests, and resets in one click', async () => {
  renderWithProviders(<SiteLabTestsPage />, { route: '/tests' });
  expect(await screen.findByText('Complete Blood Count')).toBeInTheDocument();
  expect(last()).toMatchObject({ branchId: 'b2', kind: 'test' });
  expect(screen.getByRole('button', { name: 'Reset filters' })).toBeDisabled();

  await select('Sort by', 'Price: Low to High');
  await select('Collection mode', 'Home collection');
  await waitFor(() =>
    expect(last()).toMatchObject({ branchId: 'b2', homeCollection: 'true', sort: 'price_asc' }),
  );
  await select('Collection mode', 'Hospital lab');
  await waitFor(() => expect(last()).toMatchObject({ homeCollection: 'false' }));

  // Nothing matches: says so for this branch, with the way back.
  await select('Fasting / Prep', 'Fasting required');
  expect(await screen.findByText('No tests match your filters')).toBeInTheDocument();
  expect(screen.getByText(/Nothing at East Branch matches/)).toBeInTheDocument();

  await userEvent.click(screen.getAllByRole('button', { name: 'Reset filters' })[1]!);
  expect(await screen.findByText('Complete Blood Count')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Collection mode' })).toHaveDisplayValue('All modes');
  expect(screen.getByRole('combobox', { name: 'Fasting / Prep' })).toHaveDisplayValue('All');
  expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveDisplayValue('Recommended');
});

it('ignores filters it does not know in an old link', async () => {
  renderWithProviders(<SiteLabTestsPage />, { route: '/tests?sort=best&mode=drone&fasting=maybe' });
  expect(await screen.findByText('Complete Blood Count')).toBeInTheDocument();
  expect(last()).not.toHaveProperty('homeCollection');
  expect(last()).not.toHaveProperty('fasting');
  expect(last()?.sort).toBeUndefined();
});
