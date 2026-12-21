import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConciergeBell, Building2 } from 'lucide-react';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import type { NavItem } from './navigation';
import { PanelLayout } from './PanelLayout';

beforeEach(() => {
  vi.spyOn(http, 'get').mockResolvedValue({} as never);
});

const branch = (id: string, name: string): NavItem => ({
  to: `/admin/front-desk/${id}`,
  label: name,
  crumb: `Front desk — ${name}`,
  icon: Building2,
  countLabel: 'booked today',
});
const nav: NavItem[] = [
  {
    to: '/admin/front-desk',
    label: 'Front desk',
    icon: ConciergeBell,
    section: 'Overview',
    children: [branch('b1', 'Sai Branch 1'), branch('b2', 'Sai Branch 2')],
  },
];
const badges = { '/admin/front-desk/b1': 0, '/admin/front-desk/b2': 3 };

it("opens Front desk out into its branches, each with today's bookings", async () => {
  renderWithProviders(<PanelLayout variant="admin" subtitle="Admin console" nav={nav} badges={badges} />, {
    route: '/admin/front-desk/b2',
  });
  const sidebar = screen.getAllByRole('navigation', { name: 'Main' })[0]!;
  // On a branch's desk, its section is open and the header says which branch.
  const second = within(sidebar).getByRole('link', { name: /Sai Branch 2/ });
  expect(second).toHaveAttribute('aria-current', 'page');
  expect(within(second).getByLabelText('3 booked today')).toHaveTextContent('3');
  expect(within(sidebar).getByLabelText('0 booked today')).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent(
    'Front desk — Sai Branch 2',
  );

  await userEvent.click(within(sidebar).getByRole('button', { name: 'Front desk' }));
  expect(within(sidebar).queryByRole('link', { name: /Sai Branch 2/ })).not.toBeInTheDocument();
});
