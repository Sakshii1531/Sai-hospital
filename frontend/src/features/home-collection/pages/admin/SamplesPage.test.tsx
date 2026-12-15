import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import type { HomeCollection, LabSample } from '../../api';
import { SamplesPage } from './SamplesPage';

const sample = {
  id: 's1',
  sampleCode: 'HS-19BE6A9C',
  sampleType: 'Blood',
  testIds: ['t1'],
  tests: ['Complete Blood Count'],
  status: 'processing_completed',
  attempt: 1,
  collectedAt: '2026-12-15T11:47:00Z',
  replaced: false,
  booking: {
    id: 'h1',
    bookingNo: 'HC-261215-866497',
    status: 'processing',
    patientName: 'Soham',
    gender: 'male',
    age: 18,
    date: '2026-12-15',
    branch: { id: 'b1', name: 'sai branch 1' },
  },
} as LabSample;

const booking = {
  id: 'h1',
  bookingNo: 'HC-261215-866497',
  status: 'processing',
  patient: { id: 'p1', name: 'Asha Rao', email: '' },
  forMember: { id: 'm1', name: 'Soham', relation: 'child' },
  patientDetails: { name: 'Soham', phone: '9876543210', gender: 'male', dateOfBirth: '2008-01-01', age: 18 },
  address: {
    label: 'Home',
    houseNo: '12',
    street: 'MG Road',
    locality: 'Camp',
    city: 'Pune',
    pincode: '411001',
  },
  branch: { id: 'b1', name: 'sai branch 1' },
  items: [{ testId: 't1', name: 'Complete Blood Count', fastingHours: 8, preparation: 'Water is fine' }],
  date: '2026-12-15',
  slot: { start: '17:00', end: '18:00' },
  technician: { id: 'x', name: 'Furqan', phone: '9589483234', employeeCode: '100' },
  collection: {
    identityVerified: true,
    idProofType: 'aadhaar',
    preparationFollowed: true,
    at: '2026-12-15T11:47:00Z',
  },
} as unknown as HomeCollection;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [sample],
    meta: { page: 1, limit: 30, total: 1, totalPages: 1 },
  } as never);
  vi.spyOn(http, 'get').mockResolvedValue(booking as never);
});

it('shows the sample and who it was taken from', async () => {
  renderWithProviders(<SamplesPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'View sample HS-19BE6A9C' }));

  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByRole('link', { name: /9876543210/ })).toHaveAttribute(
    'href',
    'tel:9876543210',
  );
  expect(within(dialog).getByText('18 y, Male')).toBeInTheDocument();
  expect(within(dialog).getByText('Asha Rao (child)')).toBeInTheDocument();
  expect(within(dialog).getByText(/Furqan · 100/)).toBeInTheDocument();
  expect(within(dialog).getByText(/8 h fasting\. Water is fine/)).toBeInTheDocument();
  expect(within(dialog).getByRole('link', { name: /MG Road/ })).toBeInTheDocument();
});
