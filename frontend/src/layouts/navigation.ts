import {
  BadgePercent,
  Building2,
  CalendarDays,
  FileText,
  FlaskConical,
  IdCard,
  TestTubes,
  House,
  Layers,
  LayoutDashboard,
  Phone,
  Receipt,
  Settings,
  ShieldCheck,
  Stethoscope,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  /** Label in the phone bottom bar; only items with one appear there (max 4). */
  mobileLabel?: string;
  icon: LucideIcon;
  /** Not built yet: the router renders a "coming soon" page for it. */
  comingSoon?: boolean;
  /** Sidebar group heading; consecutive items with the same section are grouped. */
  section?: string;
  /** Extra words the sidebar search matches, besides the label and section. */
  keywords?: string;
}

/** The nav item for a URL: the longest matching path (so /admin/doctors beats /admin). */
export function findCurrentItem(nav: NavItem[], pathname: string) {
  return nav
    .filter((item) =>
      item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`),
    )
    .sort((a, b) => b.to.length - a.to.length)[0];
}

/**
 * Sidebar search: items whose label, section or keywords contain every word typed
 * (case-insensitive, any order). An empty query keeps everything.
 */
export function filterNav(nav: NavItem[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return nav;
  return nav.filter((item) => {
    const text = `${item.label} ${item.section ?? ''} ${item.keywords ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The patient website's main menu (public pages). */
export const siteNav: NavItem[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/doctors', label: 'Find a doctor', icon: Stethoscope },
  { to: '/tests', label: 'Lab tests', icon: FlaskConical },
  { to: '/membership', label: 'Membership', icon: BadgePercent },
  { to: '/contact', label: 'Contact', icon: Phone },
];

/** Signed-in patients' "My account" area. */
export const accountNav: NavItem[] = [
  { to: '/account', label: 'Overview', icon: LayoutDashboard },
  { to: '/appointments', label: 'Appointments', icon: CalendarDays },
  { to: '/lab-orders', label: 'Lab reports', icon: FileText },
  { to: '/billing', label: 'Bills', icon: Receipt },
  { to: '/profile', label: 'Profile', icon: User },
];

export const adminNav: NavItem[] = [
  {
    to: '/admin',
    label: 'Dashboard',
    mobileLabel: 'Overview',
    icon: LayoutDashboard,
    section: 'Operations',
    keywords: 'home overview summary today kpi',
  },
  {
    to: '/admin/appointments',
    label: 'Appointments',
    mobileLabel: 'Appts',
    icon: CalendarDays,
    section: 'Operations',
    keywords: 'bookings opd queue visits token check in',
  },
  {
    to: '/admin/lab-orders',
    label: 'Lab orders',
    mobileLabel: 'Lab',
    icon: TestTubes,
    section: 'Operations',
    keywords: 'tests reports samples diagnostics',
  },
  {
    to: '/admin/patients',
    label: 'Patients',
    icon: Users,
    section: 'People',
    keywords: 'people users registered',
  },
  {
    to: '/admin/members',
    label: 'Members',
    icon: IdCard,
    section: 'People',
    keywords: 'memberships subscribers check-ups',
  },
  {
    to: '/admin/doctors',
    label: 'Doctors',
    icon: Stethoscope,
    section: 'People',
    keywords: 'physicians specialists staff schedule opd photo',
  },
  {
    to: '/admin/payments',
    label: 'Payments',
    mobileLabel: 'Payments',
    icon: Wallet,
    section: 'Finance',
    keywords: 'revenue receipts billing collections money cash upi card razorpay',
  },
  {
    to: '/admin/departments',
    label: 'Departments',
    icon: Layers,
    section: 'Setup',
    keywords: 'specialities specialties',
  },
  {
    to: '/admin/branches',
    label: 'Branches',
    icon: Building2,
    section: 'Setup',
    keywords: 'locations clinics centres centers',
  },
  {
    to: '/admin/diagnostics',
    label: 'Test catalogue',
    icon: FlaskConical,
    section: 'Setup',
    keywords: 'lab tests prices catalog diagnostics',
  },
  {
    to: '/admin/memberships',
    label: 'Membership plans',
    icon: BadgePercent,
    section: 'Setup',
    keywords: 'benefits discounts packages subscriptions',
  },
  {
    to: '/admin/users',
    label: 'User accounts',
    icon: ShieldCheck,
    section: 'Administration',
    keywords: 'admins staff accounts roles logins',
  },
  {
    to: '/admin/settings',
    label: 'Settings',
    icon: Settings,
    comingSoon: true,
    section: 'Administration',
    keywords: 'configuration preferences',
  },
];
