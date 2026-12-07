import {
  BadgePercent,
  Building2,
  CalendarDays,
  CalendarPlus,
  ChartColumn,
  FileText,
  FlaskConical,
  GalleryHorizontalEnd,
  IdCard,
  TestTubes,
  House,
  Layers,
  LayoutDashboard,
  Mail,
  MessageCircleQuestion,
  Star,
  MessagesSquare,
  MonitorPlay,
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
  {
    to: '/my-reports',
    label: 'Lab orders & reports',
    mobileLabel: 'Reports',
    icon: FileText,
    section: 'Health records',
  },
  { to: '/order-tests', label: 'Lab tests', icon: FlaskConical, section: 'Health records' },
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
  { to: '/my-reports', label: 'My reports', icon: FileText },
  { to: '/my-bills', label: 'My bills', icon: Receipt },
  { to: '/my-membership', label: 'My membership', icon: BadgePercent },
  { to: '/my-family', label: 'Family members', icon: Users },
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
    to: '/admin/queue',
    label: 'Live queue',
    icon: MonitorPlay,
    section: 'Operations',
    keywords: 'now serving token call next patient waiting opd',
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
    to: '/admin/support',
    label: 'Support chat',
    icon: MessagesSquare,
    section: 'Operations',
    keywords: 'messages contact us inbox enquiries help',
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
    to: '/admin/reports',
    label: 'Reports',
    icon: ChartColumn,
    section: 'Finance',
    keywords: 'analytics statistics charts csv excel export download',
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
    to: '/admin/faqs',
    label: 'FAQs',
    icon: MessageCircleQuestion,
    section: 'Setup',
    keywords: 'questions answers website help frequently asked',
  },
  {
    to: '/admin/banners',
    label: 'Home banners',
    icon: GalleryHorizontalEnd,
    section: 'Setup',
    keywords: 'carousel slider slides offers promotions app home mobile images',
  },
  {
    to: '/admin/reviews',
    label: 'Patient reviews',
    icon: Star,
    section: 'Setup',
    keywords: 'testimonials ratings feedback website home',
  },
  {
    to: '/admin/newsletter',
    label: 'Newsletter',
    icon: Mail,
    section: 'Setup',
    keywords: 'subscribers emails mailing list sign ups',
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
    section: 'Administration',
    keywords: 'configuration preferences',
  },
];
