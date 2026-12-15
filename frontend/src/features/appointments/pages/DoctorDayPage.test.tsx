import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/api';

import { dayGroups, expectedCalls, spanLabel } from '../doctor-day';
import { DoctorDayPage } from './DoctorDayPage';

const ref = (name: string) => ({ id: name, name });
const visit = (token: number, o: Partial<Appointment> = {}) => {
  const startsAt = new Date(Date.now() - (10 - token) * 20 * 60_000).toISOString();
  return {
    id: `a${token}`,
    patient: { id: `p${token}`, name: `Patient ${token}`, email: '' },
    doctor: ref('Dr. Asha Rao'),
    branch: ref('Main'),
    department: ref('Skin'),
    mode: 'in_person',
    date: startsAt.slice(0, 10),
    time: '10:00',
    startsAt,
    endsAt: startsAt,
    token,
    status: 'booked',
    priority: false,
    checkInUntil: '2099-01-01',
    ...o,
  } as Appointment;
};

const board = (entries: Appointment[], nowServingId: string | null = null) => ({
  doctor: { ...ref('Dr. Asha Rao'), department: ref('Skin'), branch: ref('Main') },
  board: {
    doctor: ref('Dr. Asha Rao'),
    date: '2026-12-14',
    slotMinutes: 20,
    nowServingId,
    nextId: null,
    summary: { waiting: 0, arrived: 0, completed: 0, noShow: 0 },
    entries,
  },
});

const history = {
  patient: { name: 'Patient 3', age: 34, bloodGroup: 'B+' },
  visits: [
    {
      id: 'old',
      mode: 'in_person',
      date: '2026-11-02',
      doctor: ref('Dr. Ravi Shah'),
      department: ref('General'),
      prescription: {
        diagnosis: 'Viral fever',
        medicines: [
          { name: 'Paracetamol 650', dosage: '1 tablet', frequency: 'Twice a day', duration: '3 days' },
        ],
        tests: [],
      },
    },
  ],
  reports: [
    { orderId: 'o1', date: '2026-11-03', tests: ['CBC'], files: [{ id: 'f1', fileName: 'cbc.pdf' }] },
  ],
};

let answer: unknown;
beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  useAuthStore.setState({
    access: { role: null, permissions: ['appointments.view', 'appointments.manage'] },
  });
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve((url.endsWith('/history') ? history : answer) as never),
  );
});
const region = (name: string) => screen.findByRole('region', { name });

it('puts the checked-in patient next, although earlier ones never arrived', async () => {
  answer = board([visit(1), visit(2), visit(6, { status: 'checked_in' })]);
  const post = vi.spyOn(http, 'post').mockResolvedValue({} as never);
  renderWithProviders(<DoctorDayPage />);

  expect(within(await region('Next patient')).getByText('Patient 6')).toBeInTheDocument();
  // The queue is who has arrived; the others are a tap away, for when there is no reception.
  expect(screen.queryByText('Patient 1')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'No reception? Show them' }));
  expect(screen.getByRole('heading', { name: /Not arrived yet\s?\(2\)/ })).toBeInTheDocument();
  expect(screen.getByText('3 h late')).toBeInTheDocument();
  await userEvent.click(within(await region('Next patient')).getByRole('button', { name: 'Call in' }));
  expect(post).toHaveBeenCalledWith('/appointments/a6/call');
});

it('finishes the current patient, then calls the next one in', async () => {
  answer = board(
    [
      visit(3, { status: 'checked_in', calledAt: new Date().toISOString() }),
      visit(4, { status: 'checked_in' }),
    ],
    'a3',
  );
  const patch = vi.spyOn(http, 'patch').mockResolvedValue({} as never);
  const post = vi.spyOn(http, 'post').mockResolvedValue({} as never);
  renderWithProviders(<DoctorDayPage />);

  expect(within(await region('With you now')).getByText('Patient 3')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Done, call #4 in' }));
  expect(patch).toHaveBeenCalledWith('/appointments/a3/status', { status: 'completed' });
  await waitFor(() => expect(post).toHaveBeenCalledWith('/appointments/a4/call'));
});

it('explains what to do when a doctor role is not linked to a doctor', async () => {
  useAuthStore.setState({ access: { role: null, permissions: ['teleconsult.conduct'] } });
  answer = { doctor: null, board: null };
  renderWithProviders(<DoctorDayPage />);
  expect(await screen.findByText(/isn't linked to a doctor/)).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Choose a doctor' })).not.toBeInTheDocument();
});

it("lets an administrator open any doctor's day", async () => {
  answer = { doctor: null, board: null };
  vi.spyOn(http, 'getPage').mockResolvedValue({
    items: [{ id: 'd7', name: 'Dr. Asha Rao', department: { id: 'x', name: 'Skin' } }],
    meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
  } as never);
  renderWithProviders(<DoctorDayPage />);
  expect(await screen.findByText('Choose a doctor', { selector: 'p' })).toBeInTheDocument();

  answer = board([visit(1)]);
  const picker = screen.getByRole('combobox', { name: 'Choose a doctor' });
  await screen.findByRole('option', { name: 'Dr. Asha Rao · Skin' });
  await userEvent.selectOptions(picker, 'd7');
  await waitFor(() =>
    expect(http.get).toHaveBeenCalledWith('/appointments/my-day', {
      params: { date: undefined, doctorId: 'd7' },
    }),
  );
  expect(await screen.findByRole('heading', { name: "Doctor's patients" })).toBeInTheDocument();
});

it('calls priority members first and keeps an earlier patient not marked done apart', () => {
  const groups = dayGroups({
    nowServingId: 'a2',
    entries: [
      visit(1, { status: 'checked_in', calledAt: '2026-12-14T04:00:00Z' }),
      visit(2, { status: 'checked_in', calledAt: '2026-12-14T05:00:00Z' }),
      visit(3, { status: 'checked_in' }),
      visit(4, { status: 'checked_in', priority: true }),
    ],
  });
  expect(groups.serving?.token).toBe(2);
  expect(groups.stillIn.map((a) => a.token)).toEqual([1]);
  expect(groups.waiting.map((a) => a.token)).toEqual([4, 3]);
  expect([spanLabel(0), spanLabel(59), spanLabel(60), spanLabel(200)]).toEqual([
    'under a minute',
    '59 min',
    '1 h',
    '3 h 20 min',
  ]);
});

it('estimates when each waiting patient will be called', () => {
  const now = Date.parse('2026-12-14T07:00:00Z');
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  expect(expectedCalls([1, 2], 20, now)).toEqual([at(0), at(20)]);
  expect(expectedCalls([1, 2], 20, now, at(-12))).toEqual([at(8), at(28)]); // 8 minutes left
  expect(expectedCalls([1, 2], 20, now, at(-45))).toEqual([at(0), at(20)]); // running over
});

it('shows how much of the usual time is used, and when it runs over', async () => {
  const serving = (minutesAgo: number) =>
    board(
      [
        visit(3, {
          status: 'checked_in',
          calledAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
        }),
      ],
      'a3',
    );
  answer = serving(12);
  const first = renderWithProviders(<DoctorDayPage />);
  expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuetext', '12 min of 20 min');
  expect(screen.getByText(/until about/)).toBeInTheDocument();
  first.unmount();
  answer = serving(25);
  renderWithProviders(<DoctorDayPage />);
  expect(await screen.findByText('5 min over')).toBeInTheDocument();
});

it('finishes with the form, then still calls the next patient although the queue has moved on', async () => {
  const serving = visit(3, { status: 'checked_in', calledAt: new Date().toISOString() });
  const next = visit(4, { status: 'checked_in' });
  const done = {
    ...serving,
    status: 'completed' as const,
    undoUntil: new Date(Date.now() + 600_000).toISOString(),
  };
  answer = board([serving, next], 'a3');
  vi.mocked(http.get).mockImplementation((url) =>
    Promise.resolve(
      (url.endsWith('/history')
        ? history
        : url.startsWith('/visits')
          ? { appointment: serving, prescription: null, canEdit: true }
          : answer) as never,
    ),
  );
  const post = vi.spyOn(http, 'post').mockImplementation((url) => {
    // From now on the queue no longer has anyone with the doctor.
    if (url.endsWith('/finish')) answer = board([done, next]);
    return Promise.resolve({ appointment: done } as never);
  });
  renderWithProviders(<DoctorDayPage />);

  await userEvent.click(await screen.findByRole('button', { name: 'Prescription & finish' }));
  await userEvent.click(await screen.findByRole('switch', { name: 'Write a prescription' }));
  await userEvent.click(screen.getByRole('button', { name: 'Finish and call #4 in' }));
  await waitFor(() => expect(post).toHaveBeenCalledWith('/appointments/a4/call'));
  expect(await screen.findByText(/visit is done/)).toBeInTheDocument();
  expect(screen.queryByText(/^Finish visit:/)).not.toBeInTheDocument();
});

it("lets a doctor's role run their own patients, with their medical history at hand", async () => {
  useAuthStore.setState({ access: { role: null, permissions: ['teleconsult.conduct'] } });
  answer = board([visit(3, { status: 'checked_in', calledAt: new Date().toISOString() }), visit(5)], 'a3');
  vi.mocked(http.get).mockImplementation((url) =>
    Promise.resolve((url.endsWith('/history') ? history : answer) as never),
  );
  vi.spyOn(http, 'getPage').mockResolvedValue({ items: [], meta: {} } as never);
  const patch = vi.spyOn(http, 'patch').mockResolvedValue({} as never);
  renderWithProviders(<DoctorDayPage />);

  const past = within(await region('Medical history'));
  expect(await past.findByText('Viral fever')).toBeInTheDocument();
  expect(past.getByText(/34 years · Blood group B\+/)).toBeInTheDocument();
  expect(past.getByText('CBC')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mark done' })).toBeInTheDocument();

  // Reception offline: the doctor checks the patient in, and the choice is remembered.
  await userEvent.click(screen.getByRole('button', { name: 'No reception? Show them' }));
  await userEvent.click(screen.getByRole('button', { name: 'Check in' }));
  expect(patch).toHaveBeenCalledWith('/appointments/a5/status', { status: 'checked_in' });
  expect(localStorage.getItem('doctor-day-show-booked')).toBe('1');
});
