import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BranchMenu, useBranchSelection } from '@/features/branches';
import { http } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';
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
const DOCTORS = [doctor('1', 'Dr. Asha', 'Skin', 'b1'), doctor('2', 'Dr. Ravi', 'Heart', 'b2')];
const page = (items: unknown[]) => ({
  items,
  meta: { page: 1, limit: 100, total: items.length, totalPages: 1 },
});

const near2 = { coords: { latitude: 22.75, longitude: 75.89 } };
const allow = vi.fn((ok: (p: unknown) => void) => ok(near2));
const deny = vi.fn((_ok: unknown, fail: () => void) => fail());
const geolocation = (getCurrentPosition: unknown) =>
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });

const put = vi.spyOn(http, 'put');
const post = vi.spyOn(http, 'post');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useAuthStore.setState({ status: 'unauthenticated', user: null });
  useBranchSelection.setState({ branchId: null, chosen: false, position: null, location: 'idle' });
  geolocation(allow);
  window.scrollTo = vi.fn();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  put.mockReset().mockResolvedValue({ saved: true });
  post.mockReset().mockResolvedValue({} as never);
  vi.spyOn(http, 'get').mockImplementation((url) => {
    const answers: Record<string, unknown> = {
      '/teleconsult/settings': { enabled: true, minNoticeMinutes: 0 },
      '/home-collection/config': { enabled: true, maxDaysAhead: 14, cities: ['Pune'] },
      '/home-visits/config': { enabled: false },
      '/appointments/availability': {
        slotMinutes: 15,
        slots: [{ time: '10:00', startsAt: '2030-01-01T04:30:00Z', available: true }],
      },
      '/appointments/quote': { baseFee: 500, discount: 0, fee: 500, reason: 'standard' },
      '/doctors/1': DOCTORS[0],
      '/doctors/2': DOCTORS[1],
    };
    return Promise.resolve((answers[url] ?? []) as never);
  });
  vi.spyOn(http, 'getPage').mockImplementation((url, config) => {
    const { branchId, departmentId, departmentIds } = (config as { params: Record<string, string> }).params;
    if (url === '/branches')
      return Promise.resolve(
        page([
          {
            id: 'b1',
            name: 'Branch 1',
            address: '1 Lake Road',
            city: 'Bhopal',
            latitude: 23.25,
            longitude: 77.41,
            isPrimary: true,
          },
          {
            id: 'b2',
            name: 'Branch 2',
            address: '2 Ring Road',
            city: 'Indore',
            latitude: 22.77,
            longitude: 75.89,
            isPrimary: false,
          },
        ]) as never,
      );
    if (url === '/departments')
      return Promise.resolve(page(['Skin', 'Heart', 'Bones'].map((id) => ({ id, name: id }))) as never);
    if (url === '/doctors') {
      const departments = (departmentIds || departmentId || '').split(',').filter(Boolean);
      return Promise.resolve(
        page(
          DOCTORS.filter(
            (d) =>
              (!branchId || d.branch.id === branchId) &&
              (!departments.length || departments.includes(d.department.id)),
          ),
        ) as never,
      );
    }
    return Promise.resolve(page([]) as never);
  });
});

const signIn = (user: object = {}) =>
  useAuthStore.setState({
    status: 'authenticated',
    user: { id: 'u1', name: 'Asha Rao', role: 'patient', mobile: '9876543210', ...user } as never,
  });

const field = (name: string | RegExp) => screen.getByRole('textbox', { name });
async function fillPatient() {
  await userEvent.type(field('Name'), 'Asha Rao');
  await userEvent.type(field("Father's name"), 'Mohan Rao');
  await userEvent.type(field('Age'), '30');
  await userEvent.type(field('Contact no.'), '9876543210');
  await userEvent.type(field('Address'), '12 MG Road, Pune');
  await userEvent.type(field('Illness / symptoms'), 'Fever');
}
const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
const branchLine = (text: RegExp) =>
  screen.findByText((_, el) => el?.tagName === 'P' && text.test(el.textContent ?? ''));

describe('a visitor', () => {
  it('starts with the patient’s details, which are checked before going on', async () => {
    renderWithProviders(<BookAppointmentPage />);
    await next();
    expect(
      screen.getByText('Name is required', { selector: '#' + CSS.escape(field('Name').id) + '-message' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter the age, or the date of birth')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Service type' })).not.toBeInTheDocument();
  });

  it('keeps age and date of birth in step, and needs only the age', async () => {
    renderWithProviders(<BookAppointmentPage />);
    await userEvent.type(field('Age'), '30');
    await userEvent.click(screen.getByRole('button', { name: /^Date of birth \(optional\)/ }));
    const calendar = within(screen.getByRole('dialog', { name: 'Date of birth (optional)' }));
    // The age gives the year to open on.
    expect(calendar.getByRole('combobox', { name: 'Year' })).toHaveValue(
      String(new Date().getFullYear() - 30),
    );
    await userEvent.selectOptions(calendar.getByRole('combobox', { name: 'Year' }), '2000');
    await userEvent.click(calendar.getByRole('button', { name: /\b1 January 2000/ }));
    expect(field('Age')).toHaveValue(String(new Date().getFullYear() - 2000));
  });

  it('books a doctor: only that service’s fields, saved as it goes, sign-in before paying', async () => {
    renderWithProviders(<BookAppointmentPage />);
    await fillPatient();
    await waitFor(
      () =>
        expect(put).toHaveBeenLastCalledWith(
          '/leads/session',
          expect.objectContaining({ name: 'Asha Rao', phone: '9876543210', age: 30, step: 'details' }),
        ),
      { timeout: 3000 },
    );
    await next();

    const service = screen.getByRole('combobox', { name: 'Service type' });
    expect(
      within(service)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      // Doctor Home Visit is switched off here (see the config above).
      'Choose a service',
      'Hospital Visit',
      'Video Consultation',
      'Lab Test',
      'Home Sample Collection',
    ]);
    await userEvent.selectOptions(service, 'home_sample');
    expect(field('PIN code')).toBeInTheDocument();
    await userEvent.selectOptions(service, 'doctor');
    expect(screen.queryByRole('textbox', { name: 'PIN code' })).not.toBeInTheDocument();

    // The nearest branch by itself.
    expect(await branchLine(/^Nearest branch: Branch 2 · 2\.2 km away$/)).toBeInTheDocument();
    await next();
    expect(screen.getByText('Choose a speciality to see its doctors')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /^Speciality/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Heart' }));
    await userEvent.click(await screen.findByRole('button', { name: /Dr. Ravi/ }));
    await next();

    await next();
    expect(screen.getByText('Pick a time to continue')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: '10:00 AM' }));
    await next();

    // Their number is filled in already.
    expect(await screen.findByRole('heading', { name: 'Verify your mobile number' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mobile number' })).toHaveValue('9876543210');
    await waitFor(
      () =>
        expect(put).toHaveBeenLastCalledWith(
          '/leads/session',
          expect.objectContaining({
            serviceType: 'doctor',
            doctorId: '2',
            time: '10:00',
            step: 'membership',
          }),
        ),
      { timeout: 3000 },
    );
    expect(post).not.toHaveBeenCalled();
  }, 30_000);

  it('a hospital visit by speciality says which doctor is free at the time', async () => {
    renderWithProviders(<BookAppointmentPage />, { route: '/book-appointment?service=hospital' });
    await fillPatient();
    await next();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Speciality' }), 'Heart');
    // Who may see them, before they pick a time.
    expect(await screen.findByText(/Doctors who may see you/)).toBeInTheDocument();
    expect(screen.getByText(/Dr\. Ravi \(₹500\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Dr\. Asha \(/)).not.toBeInTheDocument();
    await next();
    await userEvent.click(await screen.findByRole('button', { name: '10:00 AM' }));
    expect(screen.getByText(/You will see/)).toHaveTextContent(
      'You will see Dr. Ravi (MBBS), ₹500 per visit.',
    );
  }, 20_000);

  it('falls back to the main branch when the location is refused', async () => {
    geolocation(deny);
    renderWithProviders(<BookAppointmentPage />, { route: '/book-appointment?service=doctor' });
    await fillPatient();
    await next();
    expect(await branchLine(/^Branch: Branch 1$/)).toBeInTheDocument();
  }, 20_000);

  it('a doctor’s link keeps their branch, until another is picked in the header', async () => {
    renderWithProviders(
      <>
        <BranchMenu />
        <BookAppointmentPage />
      </>,
      { route: '/book-appointment?branchId=b1&departmentId=Skin&doctorId=1' },
    );
    await fillPatient();
    await next();
    expect(await branchLine(/^Branch: Branch 1/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Dr. Asha/, pressed: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Branch 2\s?\(Nearest • 2\.2 km\)/ }));
    await userEvent.click(screen.getByRole('button', { name: /2 Ring Road/ }));
    expect(await branchLine(/^Nearest branch: Branch 2/)).toBeInTheDocument();
    expect(screen.queryByText('Dr. Asha')).not.toBeInTheDocument();
  }, 20_000);
});

describe('a signed-in patient', () => {
  const toReview = async () => {
    renderWithProviders(<BookAppointmentPage />, {
      route: '/book-appointment?branchId=b1&departmentId=Skin&doctorId=1',
    });
    // What the account knows is filled in.
    expect(field('Name')).toHaveValue('Asha Rao');
    expect(field('Contact no.')).toHaveValue('9876543210');
    await userEvent.type(field("Father's name"), 'Mohan Rao');
    await userEvent.type(field('Age'), '30');
    await userEvent.type(field('Address'), '12 MG Road, Pune');
    await userEvent.type(field('Illness / symptoms'), 'Fever');
    await next();
    await screen.findByRole('button', { name: /Dr. Asha/, pressed: true });
    await next();
    await userEvent.click(await screen.findByRole('button', { name: '10:00 AM' }));
    await next();
    await screen.findByRole('heading', { name: 'Membership' });
  };
  const pay = () => userEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));

  it('without a membership: no, then straight to the payment', async () => {
    signIn();
    await toReview();
    // One service: its price, the total to pay, and how it is paid.
    const price = within(screen.getByRole('list', { name: 'Price' }));
    expect(price.getByText('Consultation · Dr. Asha')).toBeInTheDocument();
    expect(price.getByText('Total to pay')).toBeInTheDocument();
    expect(screen.getByText('Paid online in one payment to confirm the booking.')).toBeInTheDocument();
    await pay();
    expect(screen.getByText('Choose yes or no')).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    post.mockResolvedValue({ id: 'a1', status: 'pending_payment' } as never);
    await userEvent.click(screen.getByRole('radio', { name: 'No' }));
    await pay();
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/appointments',
        expect.objectContaining({
          doctorId: '1',
          time: '10:00',
          membership: 'none',
          notes: 'Fever',
          leadSessionId: expect.any(String) as string,
          intake: {
            name: 'Asha Rao',
            fatherName: 'Mohan Rao',
            age: 30,
            phone: '9876543210',
            address: '12 MG Road, Pune',
            illness: 'Fever',
          },
        }),
      ),
    );
    // Booked: nothing of it stays in the tab. (Here the page stays mounted after leaving for the
    // payment, so a fresh, empty form may be saved again; what was booked must not be in it.)
    await waitFor(() => expect(sessionStorage.getItem('booking-draft') ?? '').not.toContain('Mohan Rao'));
  }, 30_000);

  it('a membership number that can’t be used says why, and lets them go on without it', async () => {
    signIn();
    post.mockImplementation((url) =>
      Promise.resolve(
        (url === '/memberships/check'
          ? {
              memberNo: 'MEM-AB12-CD34',
              valid: false,
              reason: 'expired',
              message: 'This membership ended on 1 Jan 2026.',
            }
          : { id: 'a1', status: 'pending_payment' }) as never,
      ),
    );
    await toReview();
    await userEvent.click(screen.getByRole('radio', { name: 'Yes' }));
    await userEvent.type(field('Membership number'), 'nonsense');
    await userEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText(/like MEM-AB12-CD34/)).toBeInTheDocument();
    await userEvent.clear(field('Membership number'));
    await userEvent.type(field('Membership number'), 'mem-ab12-cd34');
    await userEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText('This membership ended on 1 Jan 2026.')).toBeInTheDocument();
    await pay();
    expect(post).not.toHaveBeenCalledWith('/appointments', expect.anything());

    await userEvent.click(screen.getByRole('button', { name: 'Continue without membership' }));
    expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
    await pay();
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/appointments', expect.objectContaining({ membership: 'none' })),
    );
  }, 30_000);
});

it('sends staff to the front desk', () => {
  signIn({ role: 'admin' });
  renderWithProviders(<BookAppointmentPage />);
  expect(screen.getByRole('link', { name: 'Open the front desk' })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument();
});

describe('a doctor home visit', () => {
  beforeEach(() => {
    const get = http.get as unknown as { getMockImplementation: () => (u: string, c?: unknown) => unknown };
    const before = get.getMockImplementation();
    vi.spyOn(http, 'get').mockImplementation(((url: string, config?: { params?: { pincode?: string } }) => {
      if (url === '/home-visits/config') return Promise.resolve({ enabled: true });
      if (url === '/home-visits/serviceability') {
        // Branch 2's doctors visit 452001; nobody goes to 411001.
        const covered = config?.params?.pincode === '452001';
        return Promise.resolve({
          pincode: config?.params?.pincode,
          serviceable: covered,
          branches: covered ? [{ id: 'b2', name: 'Branch 2', by: 'pincode' }] : [],
          message: covered ? '' : "Our doctors don't make home visits at this PIN code yet.",
          alternatives: ['hospital_visit', 'video_consultation'],
        });
      }
      return before(url, config);
    }) as never);
  });

  it('is one of the services: a PIN code nobody visits offers video or the hospital, one that is visited shows its doctors', async () => {
    renderWithProviders(<BookAppointmentPage />, { route: '/book-appointment?type=home' });
    await fillPatient();
    await next();
    const service = await screen.findByRole('combobox', { name: 'Service type' });
    expect(
      within(service)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Choose a service',
      'Hospital Visit',
      'Doctor Home Visit',
      'Video Consultation',
      'Lab Test',
      'Home Sample Collection',
    ]);
    expect(service).toHaveValue('home_visit');

    await userEvent.type(field('PIN code'), '411001');
    expect(await screen.findByText('No doctor visits this PIN code yet')).toBeInTheDocument();
    // Nothing to book here: on to Step 3 is refused.
    await next();
    expect(screen.getByRole('combobox', { name: 'Service type' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Video Consultation' }));
    expect(service).toHaveValue('video');
    await userEvent.selectOptions(service, 'home_visit');

    await userEvent.clear(field('PIN code'));
    await userEvent.type(field('PIN code'), '452001');
    expect(await screen.findByText(/Doctors from Branch 2 visit here/)).toBeInTheDocument();
    // Only the doctors of the branches that visit there.
    expect(await screen.findByRole('button', { name: /Dr. Ravi/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dr. Asha/ })).not.toBeInTheDocument();
  }, 30_000);
});

describe('a doctor’s card link', () => {
  it('asks how to see the doctor only in Service type, and keeps the doctor where they offer it', async () => {
    const get = http.get as unknown as { getMockImplementation: () => (u: string, c?: unknown) => unknown };
    const before = get.getMockImplementation();
    vi.spyOn(http, 'get').mockImplementation(((url: string, config?: unknown) =>
      url === '/doctors/1'
        ? Promise.resolve({ ...DOCTORS[0], offersVideo: true, offersHomeVisit: false })
        : before(url, config)) as never);
    renderWithProviders(<BookAppointmentPage />, {
      route: '/book-appointment?branchId=b1&departmentId=Skin&doctorId=1',
    });
    await fillPatient();
    await next();
    const yourDoctor = async () =>
      within((await screen.findByRole('heading', { name: 'Your doctor' })).closest('section')!);
    expect(await (await yourDoctor()).findByText('Dr. Asha')).toBeInTheDocument();
    // Not asked twice: no second "how" inside the card.
    expect(screen.queryByText('How do you want to see the doctor?')).not.toBeInTheDocument();

    const service = screen.getByRole('combobox', { name: 'Service type' });
    await userEvent.selectOptions(service, 'video');
    // Dr. Asha consults by video: still the doctor.
    expect(await (await yourDoctor()).findByText('Dr. Asha')).toBeInTheDocument();

    // Not for a lab test: the doctor goes.
    await userEvent.selectOptions(service, 'lab_test');
    expect(screen.queryByRole('heading', { name: 'Your doctor' })).not.toBeInTheDocument();
  }, 30_000);
});
