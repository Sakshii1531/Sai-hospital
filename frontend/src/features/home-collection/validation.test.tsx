import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/render';

import type { HomeCollection, HomeCollectionSettings } from './api';
import { CancelDialog, VisitLabDialog } from './components/BookingDialogs';
import { hospitalToday } from '@/lib/hospital-date';
import { HomeCollectionSettingsPage } from './pages/admin/HomeCollectionSettingsPage';
import { TechniciansPage } from './pages/admin/TechniciansPage';

const api = vi.hoisted(() => ({
  cancel: vi.fn(),
  visitLab: vi.fn(),
  saveSettings: vi.fn(),
  createTechnician: vi.fn(),
  settings: {} as object,
}));

vi.mock('@/features/branches', () => ({ useBranchOptions: () => [{ value: 'b1', label: 'Main' }] }));
vi.mock('./api', async (original) => {
  const mutation = (mutate: unknown) => () => ({ mutate, isPending: false, isError: false });
  return {
    ...(await original<object>()),
    useCancelHomeCollection: mutation(api.cancel),
    useVisitLabInstead: mutation(api.visitLab),
    useUpdateHcSettings: mutation(api.saveSettings),
    useCreateTechnician: mutation(api.createTechnician),
    useUpdateTechnician: mutation(vi.fn()),
    useTechnicians: () => ({
      isSuccess: true,
      data: { items: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } },
    }),
    useHomeCollectionSettings: () => ({ isSuccess: true, data: api.settings }),
  };
});

const settings: HomeCollectionSettings = {
  enabled: true,
  areas: [
    {
      pincode: '411001',
      area: 'Camp',
      city: 'Pune',
      branchId: 'b1',
      branchName: 'Main',
      extraCharge: 0,
      isActive: true,
    },
  ],
  collectionCharge: 100,
  freeCollectionAbove: 0,
  taxPercent: 0,
  slots: [{ start: '07:00', end: '08:00' }],
  slotCapacity: 2,
  workingDays: [1, 2],
  holidays: [],
  maxDaysAhead: 14,
  minLeadMinutes: 60,
  paymentHoldMinutes: 15,
  allowOnlinePayment: true,
  allowCashOnCollection: true,
  collectionOtp: false,
  freeCancellationHours: 4,
  lateCancellationFeePercent: 20,
  rescheduleCutoffHours: 4,
  maxReschedules: 2,
  channels: { email: true, sms: false, whatsapp: false },
  templates: [],
  templateVariables: [],
};

describe('home collection forms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.settings = settings;
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  it('marks each wrong setting and saves only once they are fixed', async () => {
    renderWithProviders(<HomeCollectionSettingsPage />);
    const tax = screen.getByRole('spinbutton', { name: /Tax/ });
    await userEvent.clear(tax);
    await userEvent.type(tax, '40');
    await userEvent.clear(screen.getByLabelText('PIN code'));
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '06:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(screen.getByText('Must be at most 28')).toBeInTheDocument();
    expect(screen.getByText('Enter a 6-digit PIN code')).toBeInTheDocument();
    expect(screen.getByText('End must be after start')).toBeInTheDocument();
    expect(api.saveSettings).not.toHaveBeenCalled();

    await userEvent.clear(tax);
    await userEvent.type(tax, '5');
    await userEvent.type(screen.getByLabelText('PIN code'), '411002');
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '09:00' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(api.saveSettings.mock.calls[0]?.[0]).toMatchObject({
      taxPercent: 5,
      slots: [{ start: '07:00', end: '09:00' }],
    });
  });

  it('asks for every required technician detail', async () => {
    renderWithProviders(<TechniciansPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Add technician' }));
    const submit = () => userEvent.click(screen.getAllByRole('button', { name: 'Add technician' }).at(-1)!);
    await submit();
    for (const text of ['Name is required', 'Phone number is required', 'Choose the branch'])
      expect(await screen.findByText(text)).toBeInTheDocument();
    expect(api.createTechnician).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Name'), ' Suresh Patil ');
    await userEvent.type(screen.getByLabelText('Phone'), '+91 90000 00001');
    await userEvent.type(screen.getByLabelText('Employee code'), 'T-01');
    await userEvent.selectOptions(screen.getByLabelText('Branch'), 'b1');
    await submit();
    await waitFor(() =>
      expect(api.createTechnician.mock.calls[0]?.[0]).toMatchObject({
        name: 'Suresh Patil',
        branchId: 'b1',
        leaves: [],
      }),
    );
  });

  it('never refunds more than was paid', async () => {
    const booking = {
      id: 'h1',
      bookingNo: 'HC-1',
      paidAmount: 500,
      refundedAmount: 100,
      cancelRefund: 400,
    } as HomeCollection;
    renderWithProviders(<CancelDialog booking={booking} admin open onClose={() => {}} />);
    const amount = screen.getByLabelText('Refund amount (₹)');
    const submit = screen.getByRole('button', { name: 'Cancel booking' });

    await userEvent.clear(amount);
    await userEvent.click(submit);
    expect(screen.getByText('Enter the amount')).toBeInTheDocument();
    await userEvent.type(amount, '450');
    expect(screen.getByText('At most ₹400')).toBeInTheDocument();
    expect(api.cancel).not.toHaveBeenCalled();

    await userEvent.clear(amount);
    await userEvent.type(amount, '400');
    await userEvent.click(submit);
    expect(api.cancel.mock.calls[0]?.[0]).toEqual({ id: 'h1', refundAmount: 400 });
  });

  it('moves a missed collection to a lab visit only within the valid days', async () => {
    const today = hospitalToday();
    const booking = {
      id: 'h1',
      bookingNo: 'HC-1',
      status: 'collection_failed',
      paymentStatus: 'paid',
      pricing: { total: 900 },
      labVisitUntil: today,
    } as HomeCollection;
    renderWithProviders(<VisitLabDialog booking={booking} open onClose={() => {}} />);
    expect(screen.getByText(/nothing more to pay/)).toBeInTheDocument();
    const day = screen.getByLabelText('Day of your visit');
    expect(day).toHaveAttribute('max', today);

    fireEvent.change(day, { target: { value: '2099-01-01' } });
    expect(screen.getByText('Pick a day within the dates shown')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book lab visit' })).toBeDisabled();

    fireEvent.change(day, { target: { value: today } });
    await userEvent.click(screen.getByRole('button', { name: 'Book lab visit' }));
    expect(api.visitLab.mock.calls[0]?.[0]).toEqual({ id: 'h1', date: today });
  });

  it('shows the one fee kept and the exact refund before a patient cancels a missed visit', () => {
    const booking = {
      id: 'h2',
      bookingNo: 'HC-2',
      paidAmount: 1208,
      refundedAmount: 0,
      cancelRefund: 1050,
      cancelFee: 158,
      cancelFeeReason: 'missed_visit',
    } as HomeCollection;
    renderWithProviders(<CancelDialog booking={booking} open onClose={() => {}} />);
    expect(screen.getByText('Missed-visit fee (the home visit)').nextSibling).toHaveTextContent('158');
    expect(screen.getByText('You get back').nextSibling).toHaveTextContent('1,050');
    expect(screen.getByText(/every test is refunded/)).toBeInTheDocument();
    expect(screen.queryByText('Late-cancellation fee')).toBeNull();
  });
});
