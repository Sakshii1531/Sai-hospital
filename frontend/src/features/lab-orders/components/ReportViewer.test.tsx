import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { apiClient, http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';
import type { LabOrder } from '@/types/api';

import { ReportList } from './ReportList';

const wrong = {
  id: 'r1',
  fileName: 'WhatsApp Image 2026-12-15 at 12.51.59.jpg',
  mimeType: 'image/jpeg',
  size: 120_000,
  uploadedAt: new Date().toISOString(),
};
const right = { ...wrong, id: 'r2', fileName: 'CBC report.pdf', mimeType: 'application/pdf' };
const order = {
  id: 'o1',
  orderNo: 'LAB-261215-ABC123',
  patient: { id: 'p', name: 'Asha Rao', email: '' },
  status: 'report_ready',
  paymentStatus: 'paid',
  reports: [wrong],
  reportsLocked: false,
} as unknown as LabOrder;

const post = vi.fn();
const del = vi.fn();
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:report'), revokeObjectURL: vi.fn() });
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: new Blob(['x'], { type: 'image/jpeg' }) } as never);
  post.mockReset().mockResolvedValue({ ...order, reports: [wrong, right] });
  del.mockReset().mockResolvedValue({ ...order, reports: [right] });
  vi.spyOn(http, 'post').mockImplementation(post);
  vi.spyOn(http, 'delete').mockImplementation(del);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

it('shows "View report" instead of the file name, and the file itself in the page', async () => {
  renderWithProviders(<ReportList order={order} admin />);
  expect(screen.queryByText(wrong.fileName)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'View report' }));

  const viewer = within(await screen.findByRole('dialog', { name: 'Report · LAB-261215-ABC123 · Asha Rao' }));
  expect(await viewer.findByRole('img', { name: wrong.fileName })).toHaveAttribute('src', 'blob:report');
  expect(apiClient.get).toHaveBeenCalledWith('/diagnostics/orders/o1/reports/r1/file', expect.anything());
  expect(viewer.getByRole('link', { name: 'Download' })).toHaveAttribute('download', wrong.fileName);
});

it('replaces a wrong file with the right one: the new one first, then the wrong one goes', async () => {
  renderWithProviders(<ReportList order={order} admin />);
  await userEvent.click(screen.getByRole('button', { name: 'View report' }));
  const viewer = within(await screen.findByRole('dialog'));
  await viewer.findByRole('img');

  await userEvent.click(viewer.getByRole('button', { name: 'Replace file' }));
  const file = new File(['%PDF-1.4'], 'CBC report.pdf', { type: 'application/pdf' });
  await userEvent.upload(viewer.getByTestId('report-file-input'), file);

  await waitFor(() => expect(del).toHaveBeenCalledWith('/diagnostics/orders/o1/reports/r1'));
  expect(post).toHaveBeenCalledWith('/diagnostics/orders/o1/reports', expect.any(FormData));
  expect(post.mock.invocationCallOrder[0]!).toBeLessThan(del.mock.invocationCallOrder[0]!);
  expect(await viewer.findByText('Replaced with CBC report.pdf.')).toBeInTheDocument();
});

it('deletes a file uploaded by mistake, after asking', async () => {
  renderWithProviders(<ReportList order={order} admin />);
  await userEvent.click(screen.getByRole('button', { name: 'View report' }));
  const viewer = within(await screen.findByRole('dialog'));
  await userEvent.click(viewer.getByRole('button', { name: 'Delete' }));
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/only file/));
  await waitFor(() => expect(del).toHaveBeenCalledWith('/diagnostics/orders/o1/reports/r1'));
});

it('lets the patient view the report in the page, without changing it', async () => {
  renderWithProviders(<ReportList order={{ ...order, reports: [wrong, right] }} />);
  await userEvent.click(screen.getByRole('button', { name: 'View CBC report.pdf' }));

  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByTitle('CBC report.pdf')).toHaveAttribute('src', 'blob:report');
  expect(within(dialog).getByRole('tab', { name: 'CBC report.pdf' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(within(dialog).getByRole('link', { name: 'Download' })).toBeInTheDocument();
  expect(within(dialog).queryByRole('button', { name: /Replace file|Delete|Add another file/ })).toBeNull();
});
