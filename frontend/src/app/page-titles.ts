import { accountNav, adminNav, appNav, findCurrentItem, OPEN_ADMIN_PAGES } from '@/layouts/navigation';
import type { PageMeta } from '@/lib/page-meta';

/** The public pages' titles and search snippets (`name` is the hospital's, from Admin › Settings). */
const PUBLIC: Record<string, (name: string) => PageMeta> = {
  '/': (name) => ({
    description: `Book doctor appointments, video consultations, lab tests and home sample collection at ${name}. See live slots, fees and test prices online.`,
  }),
  '/doctors': (name) => ({
    title: 'Find a doctor',
    description: `Find specialists at ${name}: qualifications, consulting days and fees. Book a hospital visit or a video consultation online.`,
  }),
  '/tests': (name) => ({
    title: 'Lab tests & health packages',
    description: `Lab test and health check-up package prices at ${name}, with preparation and report times. Book at the lab or get your sample collected at home.`,
  }),
  '/membership': (name) => ({
    title: 'Membership plans',
    description: `${name} membership plans: discounts on consultations and lab tests, free visits and health check-ups.`,
  }),
  '/about': (name) => ({
    title: 'About us',
    description: `About ${name}: our hospital, branches, specialities and care team.`,
  }),
  '/contact': (name) => ({
    title: 'Contact us',
    description: `Phone numbers, addresses, directions and opening hours of ${name}.`,
  }),
  '/blogs': (name) => ({
    title: 'Health blog',
    description: `Health tips and articles from the doctors of ${name}.`,
  }),
  '/faqs': (name) => ({
    title: 'Help & FAQs',
    description: `Answers to common questions about appointments, lab tests, reports, payments and memberships at ${name}.`,
  }),
  '/privacy': () => ({ title: 'Privacy policy' }),
  '/terms': () => ({ title: 'Terms of use' }),
  '/login': () => ({ title: 'Sign in' }),
  '/register': () => ({ title: 'Create an account' }),
  '/forgot-password': () => ({ title: 'Forgot password' }),
  '/reset-password': () => ({ title: 'Reset password' }),
};

/** The title for a path: a public page's, or the panel menu item it is under. */
export function routeMeta(pathname: string, name: string): PageMeta {
  const page = PUBLIC[pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname];
  if (page) return page(name);
  if (pathname.startsWith('/verify/member/')) return { title: 'Membership check' };
  const nav = pathname.startsWith('/admin') ? [...adminNav, ...OPEN_ADMIN_PAGES] : [...appNav, ...accountNav];
  const item = findCurrentItem(nav, pathname);
  return item && item.to !== '/' ? { title: item.label } : {};
}
