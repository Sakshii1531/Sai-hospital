import {
  BadgePercent,
  Bell,
  ClipboardCheck,
  ClipboardList,
  ConciergeBell,
  HousePlus,
  Building2,
  CalendarDays,
  CalendarPlus,
  ChartColumn,
  FileText,
  FlaskConical,
  GalleryHorizontalEnd,
  IdCard,
  Info,
  KeyRound,
  Syringe,
  TestTubes,
  House,
  Layers,
  LayoutDashboard,
  Mail,
  MessageCircleQuestion,
  Star,
  MessagesSquare,
  MonitorPlay,
  Newspaper,
  Phone,
  Receipt,
  Settings,
  ShieldCheck,
  Stethoscope,
  User,
  Users,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import type { Permission } from '@/types/api';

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
  /**
   * Admin panel: the permission a role needs to see this item and open its pages (pages under
   * its path included, e.g. /admin/home-collections/refunds). Items without one are for everyone.
   * A list means any one of them will do.
   */
  permission?: Permission | readonly Permission[];
  /** Admin panel: only for accounts linked to a doctor, whose own work it shows. */
  doctorOnly?: boolean;
}

/** Whether a role with these permissions may use the item. */
export function navItemAllowed(item: Pick<NavItem, 'permission'>, permissions: readonly Permission[]) {
  if (!item.permission) return true;
  const needed: readonly Permission[] = typeof item.permission === 'string' ? [item.permission] : item.permission;
  return needed.some((p) => permissions.includes(p));
}

/** The admin nav an account may use: what its role's permissions allow, and a doctor's own pages. */
export const navForPermissions = (
  nav: NavItem[],
  permissions: readonly Permission[],
  { isDoctor = false } = {},
) => nav.filter((item) => navItemAllowed(item, permissions) && (isDoctor || !item.doctorOnly));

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
  { to: '/about', label: 'About us', icon: Info },
  { to: '/doctors', label: 'Find a doctor', icon: Stethoscope },
  { to: '/tests', label: 'Lab tests', icon: FlaskConical },
  { to: '/membership', label: 'Membership', icon: BadgePercent },
  { to: '/blogs', label: 'Blogs', icon: Newspaper },
  { to: '/contact', label: 'Contact', icon: Phone },
];

/**
 * The installed patient app (/my-account and the other patient pages). Items with a `mobileLabel` are the bottom tabs on phones (max 4);
 * the rest live in the "More" sheet.
 */
export const appNav: NavItem[] = [
  { to: '/my-account', label: 'Home', mobileLabel: 'Home', icon: House, section: 'Care' },
  {
    to: '/book-appointment',
    label: 'Book appointment',
    mobileLabel: 'Book',
    icon: CalendarPlus,
    section: 'Care',
  },
  {
    to: '/my-appointments',
    label: 'My appointments',
    mobileLabel: 'Visits',
    icon: CalendarDays,
    section: 'Care',
  },
  { to: '/my-consultations', label: 'Video consultations', icon: Video, section: 'Care' },
  {
    to: '/my-reports',
    label: 'Lab orders & reports',
    mobileLabel: 'Reports',
    icon: FileText,
    section: 'Health records',
  },
  { to: '/order-tests', label: 'Lab tests', icon: FlaskConical, section: 'Health records' },
  { to: '/my-home-collections', label: 'Home collections', icon: HousePlus, section: 'Health records' },
  { to: '/my-notifications', label: 'Notifications', icon: Bell, section: 'Account' },
  { to: '/my-membership', label: 'Membership', icon: BadgePercent, section: 'Account' },
  { to: '/my-bills', label: 'Bills & payments', icon: Receipt, section: 'Account' },
  { to: '/my-profile', label: 'My profile', icon: User, section: 'Account' },
];

/**
 * A signed-in patient's pages on the website: the "My account" menu in the header and the side
 * menu on account pages. (Booking and ordering tests are actions, reached from buttons.)
 */
export const accountNav: NavItem[] = [
  { to: '/my-profile', label: 'My profile', icon: User },
  { to: '/my-appointments', label: 'My appointments', icon: CalendarDays },
  { to: '/my-consultations', label: 'Video consultations', icon: Video },
  { to: '/my-reports', label: 'My reports', icon: FileText },
  { to: '/my-home-collections', label: 'Home collections', icon: HousePlus },
  { to: '/my-notifications', label: 'Notifications', icon: Bell },
  { to: '/my-bills', label: 'My bills', icon: Receipt },
  { to: '/my-membership', label: 'My membership', icon: BadgePercent },
  { to: '/my-family', label: 'Family members', icon: Users },
];

export const adminNav: NavItem[] = [
  {
    to: '/admin',
    permission: 'dashboard.view',
    label: 'Dashboard',
    mobileLabel: 'Overview',
    icon: LayoutDashboard,
    section: 'Operations',
    keywords: 'home overview summary today kpi',
  },
  {
    to: '/admin/front-desk',
    permission: 'front_desk.use',
    label: 'Front desk',
    mobileLabel: 'Desk',
    icon: ConciergeBell,
    section: 'Operations',
    keywords: 'reception walk in check in arrivals counter today cash',
  },
  {
    to: '/admin/my-patients',
    // Shows only the account's own patients, so either permission will do.
    permission: ['appointments.view', 'teleconsult.conduct'],
    doctorOnly: true,
    label: 'My patients',
    mobileLabel: 'Patients',
    icon: ClipboardList,
    section: 'Operations',
    keywords: 'today queue waiting checked in next patient my day schedule',
  },
  {
    to: '/admin/appointments',
    permission: 'appointments.view',
    label: 'Appointments',
    mobileLabel: 'Appts',
    icon: CalendarDays,
    section: 'Operations',
    keywords: 'bookings opd queue visits token check in missed call back follow up',
  },
  {
    to: '/admin/queue',
    permission: 'appointments.view',
    label: 'Live queue',
    icon: MonitorPlay,
    section: 'Operations',
    keywords: 'now serving token call next patient waiting opd',
  },
  {
    to: '/admin/consultations',
    // Staff who oversee them, or a doctor's own account that conducts them.
    permission: ['teleconsult.view', 'teleconsult.conduct'],
    label: 'Video consultations',
    icon: Video,
    section: 'Operations',
    keywords: 'online teleconsultation telemedicine video call waiting room prescription refund',
  },
  {
    to: '/admin/lab-queue',
    permission: 'lab_orders.view',
    label: 'Lab queue',
    icon: Syringe,
    section: 'Operations',
    keywords: 'phlebotomy sample collection ticket waiting checked in blood',
  },
  {
    to: '/admin/lab-orders',
    permission: 'lab_orders.view',
    label: 'Lab orders',
    mobileLabel: 'Lab',
    icon: TestTubes,
    section: 'Operations',
    keywords: 'tests reports samples diagnostics',
  },
  {
    to: '/admin/home-collections',
    permission: 'home_collection.view',
    label: 'Home collection',
    icon: HousePlus,
    section: 'Operations',
    keywords: 'sample collection home visit phlebotomist technician pin code slots refunds',
  },
  {
    to: '/admin/home-collections/samples',
    permission: 'home_collection.view',
    label: 'Collection samples',
    icon: TestTubes,
    section: 'Operations',
    keywords: 'lab samples receive processing reject recollection home collection',
  },
  {
    to: '/admin/home-collections/reports',
    permission: 'home_collection.view',
    label: 'Reports to release',
    icon: ClipboardCheck,
    section: 'Operations',
    keywords: 'release upload reports lab home collection',
  },
  {
    to: '/admin/support',
    permission: 'support.manage',
    label: 'Support chat',
    icon: MessagesSquare,
    section: 'Operations',
    keywords: 'messages contact us inbox enquiries help',
  },
  {
    to: '/admin/patients',
    permission: 'patients.view',
    label: 'Patients',
    icon: Users,
    section: 'People',
    keywords: 'people users registered',
  },
  {
    to: '/admin/members',
    permission: 'memberships.view',
    label: 'Members',
    icon: IdCard,
    section: 'People',
    keywords: 'memberships subscribers check-ups',
  },
  {
    to: '/admin/doctors',
    permission: 'doctors.manage',
    label: 'Doctors',
    icon: Stethoscope,
    section: 'People',
    keywords: 'physicians specialists staff schedule opd photo',
  },
  {
    to: '/admin/payments',
    permission: 'payments.view',
    label: 'Payments',
    mobileLabel: 'Payments',
    icon: Wallet,
    section: 'Finance',
    keywords: 'revenue receipts billing collections money cash upi card razorpay',
  },
  {
    to: '/admin/reports',
    permission: 'reports.view',
    label: 'Reports',
    icon: ChartColumn,
    section: 'Finance',
    keywords: 'analytics statistics charts csv excel export download',
  },
  {
    to: '/admin/departments',
    permission: 'doctors.manage',
    label: 'Departments',
    icon: Layers,
    section: 'Setup',
    keywords: 'specialities specialties',
  },
  {
    to: '/admin/branches',
    permission: 'doctors.manage',
    label: 'Branches',
    icon: Building2,
    section: 'Setup',
    keywords: 'locations clinics centres centers',
  },
  {
    to: '/admin/diagnostics',
    permission: 'diagnostics.manage',
    label: 'Test catalogue',
    icon: FlaskConical,
    section: 'Setup',
    keywords: 'lab tests prices catalog diagnostics',
  },
  {
    to: '/admin/memberships',
    permission: 'memberships.manage',
    label: 'Membership plans',
    icon: BadgePercent,
    section: 'Setup',
    keywords: 'benefits discounts packages subscriptions',
  },
  {
    to: '/admin/faqs',
    permission: 'content.manage',
    label: 'FAQs',
    icon: MessageCircleQuestion,
    section: 'Setup',
    keywords: 'questions answers website help frequently asked',
  },
  {
    to: '/admin/banners',
    permission: 'content.manage',
    label: 'Home banners',
    icon: GalleryHorizontalEnd,
    section: 'Setup',
    keywords: 'carousel slider slides offers promotions app home mobile images',
  },
  {
    to: '/admin/blogs',
    permission: 'content.manage',
    label: 'Blogs',
    icon: Newspaper,
    section: 'Setup',
    keywords: 'articles health insights tips posts news website writing',
  },
  {
    to: '/admin/about',
    permission: 'content.manage',
    label: 'About us page',
    icon: Info,
    section: 'Setup',
    keywords: 'website history vision mission values facilities infrastructure achievements gallery photos',
  },
  {
    to: '/admin/reviews',
    permission: 'content.manage',
    label: 'Patient reviews',
    icon: Star,
    section: 'Setup',
    keywords: 'testimonials ratings feedback website home',
  },
  {
    to: '/admin/newsletter',
    permission: 'content.manage',
    label: 'Newsletter',
    icon: Mail,
    section: 'Setup',
    keywords: 'subscribers emails mailing list sign ups',
  },
  {
    to: '/admin/users',
    permission: 'users.view',
    label: 'Staff accounts',
    icon: ShieldCheck,
    section: 'Administration',
    keywords: 'users admins staff accounts logins receptionist technician accountant',
  },
  {
    to: '/admin/roles',
    permission: 'users.view',
    label: 'Roles & permissions',
    icon: KeyRound,
    section: 'Administration',
    keywords: 'access rbac rights privileges super admin',
  },
  {
    to: '/admin/settings',
    permission: 'settings.manage',
    label: 'Settings',
    icon: Settings,
    section: 'Administration',
    keywords: 'configuration preferences appointment validity days missed check in',
  },
];

