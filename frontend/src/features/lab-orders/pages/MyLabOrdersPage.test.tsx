import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { downloadFile } from '@/lib/download';
import { renderWithProviders } from '@/test/render';
import type { LabOrder } from '@/types/api';

import { MyLabOrdersPage } from './MyLabOrdersPage';

vi.mock('@/lib/download', () => ({ downloadFile: vi.fn(() => Promise.resolve()) }));

const item = (testId: string, name: string, price: number) => ({
  testId,
  name,
  code: testId,
  category: 'Blood',
  price,
  turnaroundHours: 24,
});
const order = (o: Partial<LabOrder>) =>
  ({
    id: 'l1',
    orderNo: 'LAB-261215-A3A320',
    patient: { id: 'p1', name: 'Asha Rao', email: '' },
    branch: { id: 'b2', name: 'sai branch 2' },
    items: [item('t1', 'Complete Blood Count', 350)],
    subtotal: 350,
    discount: 0,
    total: 350,
    date: '2026-12-15',
    collectionWindow: 'anytime',
    status: 'ordered',
    paymentStatus: 'paid',
    reports: [],
    reportsLocked: false,
    ...o,
  }) as LabOrder;

let orders: LabOrder[];
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(http, 'getPage').mockImplementation(
    () =>
      Promise.resolve({
        items: orders,
        meta: { page: 1, limit: 10, total: orders.length, totalPages: 1 },
      }) as never,
  );
  // The patient's reviews (none yet), and the payment config.
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve((url === '/reviews/mine' ? [] : { onlineEnabled: true }) as never),
  );
});

describe('my lab orders', () => {
  it('names each order by its tests, and lets a ready report be viewed or downloaded', async () => {
    orders = [
      order({
        id: 'l2',
        status: 'report_ready',
        combinedBookingId: 'bk1',
        items: [item('t1', 'Complete Blood Count', 350), item('t2', 'Lipid profile', 600)],
        total: 950,
        reports: [
          { id: 'r1', fileName: 'cbc.pdf', mimeType: 'application/pdf', size: 9, uploadedAt: '2026-12-15' },
        ],
      }),
      order({}),
    ];
    renderWithProviders(<MyLabOrdersPage />);

    const ready = (await screen.findByRole('heading', { name: 'Complete Blood Count + 1 more' })).closest(
      'article',
    )!;
    expect(within(ready as HTMLElement).getAllByText('Report ready').length).toBeGreaterThan(0);
    expect(within(ready as HTMLElement).getByRole('link', { name: 'View booking' })).toBeInTheDocument();
    await userEvent.click(within(ready as HTMLElement).getByRole('button', { name: 'Download cbc.pdf' }));
    expect(downloadFile).toHaveBeenCalledWith('/diagnostics/orders/l2/reports/r1/file', 'cbc.pdf');

    const waiting = screen.getByRole('heading', { name: 'Complete Blood Count' }).closest('article')!;
    expect(within(waiting as HTMLElement).getByText(/report will appear here/)).toBeInTheDocument();
    expect(
      within(waiting as HTMLElement).getByRole('button', { name: /Show the QR code/ }),
    ).toBeInTheDocument();
  });
});
