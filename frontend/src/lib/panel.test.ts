import { afterEach, expect, it } from 'vitest';

import { activePanel, panelForPath, setActivePanel } from './panel';

afterEach(() => setActivePanel('patient'));

it('gives the admin panel (and staff password reset) its own session', () => {
  for (const path of [
    '/admin',
    '/admin/login',
    '/admin/consultations/1',
    '/forgot-password',
    '/reset-password',
    '/verify/member/MEM-7K2P-9XQ4',
  ])
    expect(panelForPath(path)).toBe('admin');
  for (const path of ['/', '/login', '/my-consultations', '/administration'])
    expect(panelForPath(path)).toBe('patient');
});

it('starts on the panel of the address', () => {
  expect(activePanel()).toBe('patient');
});
