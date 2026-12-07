import { isInstalledApp } from '@/hooks/use-installed-app';
import type { Role } from '@/types/api';

/**
 * Where each role lands after signing in. Patients return to Home (the website on desktop, the
 * app's home screen on phones, with their next visit on it); the installed app in a desktop
 * window opens its dashboard, the home of its sidebar.
 */
export function homePathFor(role: Role): string {
  if (role === 'admin') return '/admin';
  const desktop = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 64rem)').matches;
  return isInstalledApp() && desktop ? '/my-account' : '/';
}
