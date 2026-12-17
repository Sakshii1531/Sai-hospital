import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import { NotificationsBell } from './NotificationsBell';

const page = {
  items: [
    {
      id: 'm1',
      event: 'staff.appointment_booked',
      title: 'New appointment booked online',
      body: 'Asha booked Dr. Rao',
      link: '/admin/appointments',
      read: false,
      deliveries: [],
      createdAt: '2026-12-17T09:41:19.362Z',
    },
  ],
  meta: { page: 1, limit: 8, total: 1, totalPages: 1 },
};

describe('notifications bell', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the latest messages, with a link to all of them', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ unread: 1 });
    vi.spyOn(http, 'getPage').mockResolvedValue(page as never);
    renderWithProviders(<NotificationsBell allPath="/admin/notifications" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    expect(await screen.findByText('New appointment booked online')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See all notifications' })).toHaveAttribute(
      'href',
      '/admin/notifications',
    );
  });

  it('says so when the list could not load, and can try again (never an empty box)', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ unread: 12 });
    const getPage = vi.spyOn(http, 'getPage').mockRejectedValueOnce(new Error('offline'));
    renderWithProviders(<NotificationsBell />);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 12 unread' }));
    expect(await screen.findByText("Couldn't load your notifications.")).toBeInTheDocument();

    getPage.mockResolvedValue(page as never);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('New appointment booked online')).toBeInTheDocument();
  });
});
