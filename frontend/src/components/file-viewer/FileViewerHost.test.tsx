import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { closeFile, fileNameOf, linkedFile, viewFile } from '@/lib/file-viewer';
import { renderWithProviders } from '@/test/render';

import { FileViewerHost } from './FileViewerHost';

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:file');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  act(() => closeFile());
  vi.unstubAllGlobals();
});

const pdf = new Blob(['%PDF'], { type: 'application/pdf' });

it('shows a file in a card over the page, to download or close', async () => {
  renderWithProviders(<FileViewerHost />);
  act(() =>
    viewFile({
      title: 'Prescription',
      fileName: 'prescription.pdf',
      load: () => Promise.resolve({ blob: pdf }),
    }),
  );

  const card = await screen.findByRole('dialog', { name: 'Prescription' });
  expect(await within(card).findByTitle('prescription.pdf')).toHaveAttribute('src', 'blob:file');
  expect(within(card).getByRole('link', { name: 'Download' })).toHaveAttribute(
    'download',
    'prescription.pdf',
  );

  await userEvent.click(within(card).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog', { name: 'Prescription' })).not.toBeInTheDocument();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
});

it('says so in the card when the file cannot be loaded', async () => {
  renderWithProviders(<FileViewerHost />);
  act(() => viewFile({ title: 'Lab report', load: () => Promise.reject(new Error('expired')) }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Download' })).not.toBeInTheDocument();
});

it('fetches a signed link and takes the name the server gives', async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(
      new Response(pdf, { headers: { 'content-disposition': "inline; filename*=UTF-8''CBC%20report.pdf" } }),
    ),
  );
  vi.stubGlobal('fetch', fetch);
  const file = await linkedFile(() => Promise.resolve('http://api/files/r1?sig=x'))();
  expect(fetch).toHaveBeenCalledWith('http://api/files/r1?sig=x');
  expect(file.fileName).toBe('CBC report.pdf');
  expect(fileNameOf('attachment; filename="receipt.pdf"')).toBe('receipt.pdf');
});
