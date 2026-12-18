import { screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { Appointment, Permission } from '@/types/api';

import { AppointmentDetailsModal } from './AppointmentDetailsModal';

const appointment = {
  bookingNo: 'APT-5F2A9C01',
  id: 'a1',
  patient: { id: 'p1', name: 'Asha Verma', email: '', phone: '+91 98765 43210' },
  doctor: { id: 'd1', name: 'Dr. Rohan Mehta' },
  branch: { id: 'b1', name: 'Sai Branch 1' },
  department: { id: 'x1', name: 'Cardiology' },
  mode: 'in_person',
  date: '2026-12-14',
  time: '10:30',
  startsAt: '2026-12-14T05:00:00.000Z',
  endsAt: '2026-12-14T05:15:00.000Z',
  token: 4,
  baseFee: 700,
  discount: 100,
  fee: 600,
  freeConsultation: false,
  priority: false,
  paymentStatus: 'paid',
  status: 'completed',
  notes: 'Chest pain since Friday',
  rescheduleCount: 1,
  canReschedule: false,
  bookedBy: 'patient',
  createdAt: '2026-12-10T05:00:00.000Z',
} satisfies Appointment;

const payment = {
  id: 'pay1',
  receiptNo: 'INV-7',
  referenceId: 'a1',
  purpose: 'appointment',
  amount: 600,
  method: 'cash',
  status: 'paid',
  createdAt: appointment.createdAt,
};
const signIn = (...permissions: Permission[]) =>
  useAuthStore.setState({ access: { role: null, permissions } });
const show = (a: Appointment) =>
  renderWithProviders(<AppointmentDetailsModal appointment={a} onClose={() => {}} />);

let getPage: ReturnType<typeof vi.spyOn>;
let current: Appointment;
beforeEach(() => {
  vi.restoreAllMocks();
  current = appointment;
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve(
      (url === '/users/p1'
        ? { id: 'p1', name: 'Asha Verma', bloodGroup: 'O+', address: '4 Lake Road' }
        : current) as never,
    ),
  );
  getPage = vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [payment, { ...payment, id: 'pay2', receiptNo: 'INV-8', referenceId: 'other' }],
    meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
  } as never);
});

it('shows the visit, the patient and only this visit’s payment', async () => {
  signIn('appointments.view', 'appointments.manage', 'payments.view');
  show(appointment);
  for (const text of [
    'Dr. Rohan Mehta',
    'Cardiology',
    'Sai Branch 1',
    'Chest pain since Friday',
    '₹700',
    '₹600',
  ])
    expect(screen.getByText(text)).toBeInTheDocument();
  expect(await screen.findByText('O+')).toBeInTheDocument();
  expect(screen.getByText('4 Lake Road')).toBeInTheDocument();
  expect(await screen.findByText(/INV-7/)).toBeInTheDocument();
  expect(screen.queryByText(/INV-8/)).not.toBeInTheDocument();
});

it('asks only for what the staff member may see', async () => {
  signIn('appointments.view');
  show(appointment);
  expect(await screen.findByText('Dr. Rohan Mehta')).toBeInTheDocument();
  expect(http.get).not.toHaveBeenCalledWith('/users/p1');
  expect(getPage).not.toHaveBeenCalled();
});

it('never passes the account holder’s health details off as a family member’s', async () => {
  signIn('appointments.view', 'appointments.manage');
  current = { ...appointment, forMember: { id: 'm1', name: 'Aarav', relation: 'child' } };
  show(current);
  expect(await screen.findByText('4 Lake Road')).toBeInTheDocument();
  expect(screen.getByText('Aarav (Child)')).toBeInTheDocument();
  expect(screen.queryByText('O+')).not.toBeInTheDocument();
});

it('says what happened to a video call the patient missed, and links to it', async () => {
  signIn('appointments.view', 'teleconsult.view');
  current = { ...appointment, mode: 'video', status: 'no_show' };
  getPage.mockResolvedValue({
    items: [{ id: 'c1', status: 'missed', paymentState: 'paid', patient: { name: 'Asha Verma' } }],
    meta: { page: 1, limit: 1, total: 1, totalPages: 1 },
  });
  show(current);
  expect(
    await screen.findByText(/did not join the video call.*₹600 fee was paid and has not been refunded/),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View consultation record' })).toHaveAttribute(
    'href',
    '/admin/consultations/c1',
  );
  expect(screen.queryByText('Token')).not.toBeInTheDocument();
});

it('opens the video call itself while it can still take place', async () => {
  signIn('appointments.view', 'teleconsult.view');
  current = { ...appointment, mode: 'video', status: 'booked' };
  getPage.mockResolvedValue({
    items: [{ id: 'c1', status: 'scheduled', paymentState: 'paid', patient: { name: 'Asha Verma' } }],
    meta: { page: 1, limit: 1, total: 1, totalPages: 1 },
  });
  show(current);
  expect(await screen.findByRole('link', { name: 'Open video consultation' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'View consultation record' })).not.toBeInTheDocument();
});
