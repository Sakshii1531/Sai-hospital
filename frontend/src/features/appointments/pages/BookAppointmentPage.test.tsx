import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { BranchMenu, useBranchSelection } from '@/features/branches';
import { renderWithProviders } from '@/test/render';

import { BookAppointmentPage } from './BookAppointmentPage';

const doctor = (id: string, name: string, dept: string, branch: string) => ({
  id,
  name,
  department: { id: dept, name: dept },
  branch: { id: branch, name: branch },
  qualification: 'MBBS',
  experienceYears: 5,
  consultationFee: 500,
  slotMinutes: 15,
});
const page = (items: unknown[]) => ({ items, meta: { page: 1, limit: 100, total: items.length, totalPages: 1 } });

const near2 = { coords: { latitude: 22.75, longitude: 75.89 } };
const allow = vi.fn((ok: (p: unknown) => void) => ok(near2));
const deny = vi.fn((_ok: unknown, fail: () => void) => fail());
const geolocation = (getCurrentPosition: unknown) =>
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });

beforeEach(() => {
  localStorage.clear();
  useBranchSelection.setState({ branchId: null, chosen: false, position: null, location: 'idle' });
  geolocation(allow);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(http, 'get').mockImplementation((url) =>
    Promise.resolve((url === '/teleconsult/settings' ? { enabled: true } : url.includes('/slots') || url.includes('availability') ? { slotMinutes: 15, slots: [{ time: '10:00', startsAt: '2030-01-01T04:30:00Z', available: true }] } : []) as never),
  );
  vi.spyOn(http, 'getPage').mockImplementation((url, config) => {
    if (url === '/branches')
      return Promise.resolve(
        page([
          { id: 'b1', name: 'Branch 1', address: '1 Lake Road', city: 'Bhopal', latitude: 23.25, longitude: 77.41, isPrimary: true },
          { id: 'b2', name: 'Branch 2', address: '2 Ring Road', city: 'Indore', latitude: 22.77, longitude: 75.89, isPrimary: false },
        ]) as never,
      );
    if (url === '/departments')
      return Promise.resolve(page(['Skin', 'Heart', 'Bones'].map((id) => ({ id, name: id }))) as never);
    if (url === '/doctors') {
      const { branchId } = (config as { params: { branchId?: string } }).params;
      const all = [doctor('1', 'Dr. Asha', 'Skin', 'b1'), doctor('2', 'Dr. Ravi', 'Heart', 'b2')];
      return Promise.resolve(page(all.filter((d) => !branchId || d.branch.id === branchId)) as never);
    }
    return Promise.resolve(page([]) as never);
  });
});

const branchLine = (text: RegExp) =>
  screen.findByText((_, el) => el?.tagName === 'P' && text.test(el.textContent ?? ''));

it('uses the nearest branch by itself, and remembers a change', async () => {
  renderWithProviders(<BookAppointmentPage />);
  expect(await branchLine(/^Nearest branch: Branch 2 · 2\.2 km away$/)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Branch' })).not.toBeInTheDocument();
  expect(localStorage.getItem('selected-branch')).toContain('"branchId":"b2"');
  expect(localStorage.getItem('selected-branch')).not.toContain('latitude');

  // The specialities are in a dropdown, closed until it is opened
  expect(screen.queryByRole('checkbox', { name: 'Heart' })).not.toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Speciality: Select speciality' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Heart' }));
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('checkbox', { name: 'Heart' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Speciality: Heart' })).toBeInTheDocument();
  expect(await screen.findByText('Dr. Ravi')).toBeInTheDocument();
  expect(screen.queryByText('Dr. Asha')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Change branch' }));
  await userEvent.click(screen.getByRole('button', { name: /Branch 1/ }));
  expect(await branchLine(/^Branch: Branch 1/)).toBeInTheDocument();
  expect(await screen.findByText('Dr. Asha')).toBeInTheDocument();
  expect(localStorage.getItem('selected-branch')).toContain('"branchId":"b1","chosen":true');
});

it('falls back to the main branch when the location is refused', async () => {
  geolocation(deny);
  renderWithProviders(<BookAppointmentPage />);
  expect(await branchLine(/^Branch: Branch 1$/)).toBeInTheDocument();
});

it('keeps the branch of a doctor opened from a link, even when another is nearer', async () => {
  renderWithProviders(<BookAppointmentPage />, {
    route: '/book-appointment?branchId=b1&departmentId=Skin&doctorId=1',
  });
  expect(await branchLine(/^Branch: Branch 1/)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /Dr. Asha/, pressed: true })).toBeInTheDocument();

  // How long the consultation lasts: on the doctor, above the times, and in the summary
  expect(screen.getByText('15 min consultation')).toBeInTheDocument();
  expect(await screen.findByText('15 minutes')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^10:00/ }));
  expect(screen.getByText(/10:00 .* · 15 min$/)).toBeInTheDocument();
});

it('follows a branch switched in the website header, dropping the other branch’s doctor', async () => {
  renderWithProviders(
    <>
      <BranchMenu />
      <BookAppointmentPage />
    </>,
    { route: '/book-appointment?branchId=b1&departmentId=Skin&doctorId=1' },
  );
  expect(await screen.findByRole('button', { name: /Dr. Asha/, pressed: true })).toBeInTheDocument();
  // The header already shows the nearest branch: picking that same one still moves the booking.
  await userEvent.click(screen.getByRole('button', { name: /Branch 2\s?\(Nearest • 2\.2 km\)/ }));
  await userEvent.click(screen.getByRole('button', { name: /2 Ring Road/ }));
  expect(await branchLine(/^Nearest branch: Branch 2/)).toBeInTheDocument();
  expect(screen.queryByText('Dr. Asha')).not.toBeInTheDocument();
  expect(screen.queryByText('Choose your branch')).not.toBeInTheDocument();
});

it('online: every branch’s video doctors, narrowed by any speciality', async () => {
  renderWithProviders(<BookAppointmentPage />);
  await userEvent.click(screen.getByRole('button', { name: /Online consultation/ }));
  expect(await screen.findByText('Dr. Asha')).toBeInTheDocument();
  expect(screen.getByText('Dr. Ravi')).toBeInTheDocument();
  expect(screen.queryByText('Change branch')).not.toBeInTheDocument();

  await userEvent.click(await screen.findByRole('button', { name: /^Speciality/ }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Heart' }));
  expect(screen.queryByText('Dr. Asha')).not.toBeInTheDocument();
  // The same section as for a hospital visit: several can be ticked, and none means every doctor
  await userEvent.click(screen.getByRole('checkbox', { name: 'Skin' }));
  expect(screen.getByText('Dr. Asha')).toBeInTheDocument();
  expect(screen.getByText('Dr. Ravi')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Skin' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Heart' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'Bones' }));
  expect(screen.getByText('No online doctor for this speciality right now')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Bones' }));
  expect(screen.getByText('Dr. Asha')).toBeInTheDocument();
});
