import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { renderWithProviders } from '@/test/render';
import type { Appointment, Visit } from '@/types/api';

import { bookableDate, lastBookingDay } from './booking-window';
import { FinishVisitDialog } from './components/FinishVisitDialog';
import { followUpPath } from './follow-up';
import { VisitPage } from './pages/VisitPage';

const now = new Date().toISOString();
const appointment = {
  id: 'a6',
  patient: { id: 'p', name: 'Asha Rao', email: '' },
  doctor: { id: 'd1', name: 'Dr. Meera Iyer' },
  branch: { id: 'b1', name: 'Main' },
  department: { id: 'x1', name: 'Skin' },
  mode: 'in_person',
  date: hospitalToday(),
  time: '10:00',
  startsAt: now,
  endsAt: now,
  token: 6,
  baseFee: 500,
  fee: 500,
  discount: 0,
  priority: false,
  paymentStatus: 'paid',
  status: 'checked_in',
  notes: 'Fever for 3 days',
} as Appointment;
const visit = (o: Partial<Visit> = {}): Visit => ({ appointment, prescription: null, canEdit: true, ...o });

let answer: Visit;
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  answer = visit();
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve((url.startsWith('/visits') ? answer : []) as never),
  );
  vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [],
    meta: { page: 1, limit: 1, total: 0, totalPages: 1 },
  } as never);
});

describe('finishing a visit', () => {
  const open = () => {
    const onFinished = vi.fn();
    renderWithProviders(
      <FinishVisitDialog
        appointment={appointment}
        next={{ ...appointment, id: 'a7', token: 7 }}
        onFinished={onFinished}
        onClose={() => {}}
      />,
    );
    return onFinished;
  };

  it('needs a diagnosis, then sends the prescription and private notes and calls the next patient', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue(visit() as never);
    const onFinished = open();
    const finishAndCall = await screen.findByRole('button', { name: 'Finish and call #7 in' });
    expect(screen.getByLabelText('Complaints (optional)')).toHaveValue('Fever for 3 days');
    await userEvent.click(finishAndCall);
    expect(await screen.findByText('Enter the diagnosis')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Diagnosis'), 'Viral fever');
    await userEvent.type(screen.getByLabelText('Private notes (optional)'), 'Anxious');
    await userEvent.click(finishAndCall);
    await waitFor(() => expect(onFinished).toHaveBeenCalledWith(expect.anything(), true));
    expect(post).toHaveBeenCalledWith(
      '/visits/a6/finish',
      expect.objectContaining({
        notes: 'Anxious',
        prescription: expect.objectContaining({ diagnosis: 'Viral fever' }),
      }),
    );
  });

  it('can finish without a prescription', async () => {
    const post = vi.spyOn(http, 'post').mockResolvedValue(visit() as never);
    const onFinished = open();
    await userEvent.click(await screen.findByRole('switch', { name: 'Write a prescription' }));
    await userEvent.click(screen.getByRole('button', { name: 'Finish visit' }));
    await waitFor(() => expect(onFinished).toHaveBeenCalledWith(expect.anything(), false));
    expect(post).toHaveBeenCalledWith('/visits/a6/finish', { notes: '' });
  });
});

describe('the patient’s visit page', () => {
  const show = () =>
    renderWithProviders(
      <Routes>
        <Route path="/my-appointments/:id" element={<VisitPage />} />
      </Routes>,
      { route: '/my-appointments/a6' },
    );
  const followUpDate = addDays(hospitalToday(), 30);

  it('shows the prescription, the follow-up to book and takes a rating', async () => {
    answer = visit({
      canEdit: false,
      appointment: { ...appointment, status: 'completed', hasPrescription: true, followUpDate },
      prescription: {
        id: 'r1',
        appointmentId: 'a6',
        doctor: appointment.doctor,
        branch: appointment.branch,
        patientName: 'Asha Rao',
        diagnosis: 'Viral fever',
        medicines: [{ name: 'Paracetamol', dosage: '650 mg', frequency: 'Twice a day', duration: '3 days' }],
        tests: [],
        version: 1,
        issuedAt: now,
        updatedAt: now,
        consultedAt: now,
      },
    });
    const post = vi.spyOn(http, 'post').mockResolvedValue(answer as never);
    show();
    expect(await screen.findByText('Viral fever')).toBeInTheDocument();
    expect(screen.getByText('Paracetamol')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Book follow-up' })).toHaveAttribute(
      'href',
      expect.stringContaining(`date=${followUpDate}`),
    );

    // The visit's review: the same one as on the visits list, tagged with the visit by the app.
    await userEvent.click(await screen.findByRole('button', { name: 'Rate your experience' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(screen.getByText('Choose 1 to 5 stars')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '4: Very good' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(post).toHaveBeenCalledWith('/reviews/mine', {
      kind: 'appointment',
      bookingId: 'a6',
      rating: 4,
      showOnWebsite: true,
    });
  });

  it('offers neither a rating nor a prescription before the visit is over', async () => {
    show();
    expect(await screen.findByText('Dr. Meera Iyer')).toBeInTheDocument();
    expect(screen.queryByText(/How was your visit/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Prescription' })).not.toBeInTheDocument();
  });
});

it('takes a follow-up date from its link, and offers days up to it', () => {
  const today = '2026-12-14';
  expect(bookableDate('2027-01-13', today)).toBe('2027-01-13');
  for (const bad of [null, '2026-12-01', '2027-06-01', 'soon']) expect(bookableDate(bad, today)).toBe(today);
  expect(lastBookingDay(today, today)).toBe('2026-12-27');
  expect(lastBookingDay('2027-01-13', today)).toBe('2027-01-16');
  // A follow-up day that has passed: from today
  expect(followUpPath({ ...appointment, followUpDate: '2026-12-01' }, today)).not.toContain('date=');
});
