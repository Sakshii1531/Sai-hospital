import {
  BadgePercent,
  Bell,
  BellRing,
  BriefcaseMedical,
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
  Megaphone,
  MessageCircleQuestion,
  Star,
  MessagesSquare,
  MonitorPlay,
  Newspaper,
  Phone,
  PhoneOutgoing,
  Receipt,
  Settings,
  ShieldCheck,
  Stethoscope,
  User,
  UserCog,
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
  /**
   * Admin panel: a doctor's own work. Shown to accounts linked to a doctor, and to roles that may
   * see every appointment (who pick a doctor there), under `othersLabel`.
   */
  doctorOnly?: boolean;
  othersLabel?: string;
  /** Optional nested subsections under this item (e.g. Home visits → Settings). */
  children?: NavItem[];
  /** The header breadcrumb, when it should say more than the label (e.g. "Front desk — Main"). */
  crumb?: string;
  /**
   * A subsection whose badge is a plain count (shown even at 0), not an alert: what it counts, for
   * screen readers (e.g. "booked today").
   */
  countLabel?: string;
}

/** Whether a role with these permissions may use the item. */
export function navItemAllowed(item: Pick<NavItem, 'permission'>, permissions: readonly Permission[]) {
  if (!item.permission) return true;
  const needed: readonly Permission[] =
    typeof item.permission === 'string' ? [item.permission] : item.permission;
  return needed.some((p) => permissions.includes(p));
}

/** The admin nav an account may use: what its role's permissions allow, and a doctor's own pages. */
export const navForPermissions = (
  nav: NavItem[],
  permissions: readonly Permission[],
  { isDoctor = false } = {},
): NavItem[] =>
  nav.flatMap((item): NavItem[] => {
    if (!navItemAllowed(item, permissions)) return [];
    const allowedChildren = item.children
      ? navForPermissions(item.children, permissions, { isDoctor })
      : undefined;
    const withChildren = allowedChildren ? { ...item, children: allowedChildren } : item;
    if (!item.doctorOnly || isDoctor) return [withChildren];
    // Not a doctor: staff who see every appointment open any doctor's day instead.
    return permissions.includes('appointments.view')
      ? [{ ...withChildren, label: item.othersLabel ?? item.label }]
      : [];
  });

/** The nav item for a URL: the longest matching path (so /admin/doctors beats /admin). */
export function findCurrentItem(nav: NavItem[], pathname: string) {
  const all = nav.flatMap((item) =>
    item.children
      ? [...item.children.map((c) => ({ ...c, section: c.section ?? item.section })), item]
      : [item],
  );
  return all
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
  const matches = (item: NavItem, parentSection?: string) => {
    const text = `${item.label} ${item.section ?? parentSection ?? ''} ${item.keywords ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return nav.flatMap((item) => {
    if (matches(item)) return [item];
    const matchingChildren = item.children?.filter((c) => matches(c, item.section));
    if (matchingChildren && matchingChildren.length > 0) {
      return [{ ...item, children: matchingChildren }];
    }
    return [];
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
  { to: '/my-home-visits', label: 'Doctor home visits', icon: BriefcaseMedical, section: 'Care' },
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
  { to: '/my-home-visits', label: 'Doctor home visits', icon: BriefcaseMedical },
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
    section: 'Overview',
    keywords: 'home overview summary today kpi',
  },
  {
    to: '/admin/front-desk',
    permission: 'front_desk.use',
    label: 'Front desk',
    mobileLabel: 'Desk',
    icon: ConciergeBell,
    section: 'Overview',
    keywords: 'reception walk in check in arrivals counter today cash',
  },

  {
    to: '/admin/doctors',
    permission: 'doctors.manage',
    label: 'Doctors',
    icon: Stethoscope,
    section: 'Doctors & OPD',
    keywords: 'physicians specialists staff schedule opd photo',
  },
  {
    to: '/admin/departments',
    permission: 'doctors.manage',
    label: 'Departments',
    icon: Layers,
    section: 'Doctors & OPD',
    keywords: 'specialities specialties',
  },
  {
    to: '/admin/my-patients',
    // Shows only the account's own patients, so either permission will do.
    permission: ['appointments.view', 'teleconsult.conduct'],
    doctorOnly: true,
    othersLabel: "Doctors' patients",
    label: 'My patients',
    mobileLabel: 'Patients',
    icon: ClipboardList,
    section: 'Doctors & OPD',
    keywords: 'today queue waiting checked in next patient my day schedule',
  },
  {
    to: '/admin/appointments',
    permission: 'appointments.view',
    label: 'Appointments',
    mobileLabel: 'Appts',
    icon: CalendarDays,
    section: 'Doctors & OPD',
    keywords: 'bookings opd queue visits token check in missed call back follow up',
  },
  {
    to: '/admin/queue',
    permission: 'appointments.view',
    label: 'Live queue',
    icon: MonitorPlay,
    section: 'Doctors & OPD',
    keywords: 'now serving token call next patient waiting opd',
  },
  {
    to: '/admin/consultations',
    // Staff who oversee them, or a doctor's own account that conducts them.
    permission: ['teleconsult.view', 'teleconsult.conduct'],
    label: 'Video consultations',
    icon: Video,
    section: 'Doctors & OPD',
    keywords: 'online teleconsultation telemedicine video call waiting room prescription refund',
  },
  {
    to: '/admin/home-visits',
    // Staff who run them, or a doctor's own account that makes them.
    permission: ['home_visits.view', 'home_visits.manage', 'teleconsult.conduct'],
    label: 'Home visits',
    icon: BriefcaseMedical,
    section: 'Doctors & OPD',
    keywords: 'house call at home route maps code dispatch on the way',
    children: [
      {
        to: '/admin/home-visits',
        permission: ['home_visits.view', 'home_visits.manage', 'teleconsult.conduct'],
        label: 'Visits',
        icon: ClipboardList,
        keywords: 'home visits queue list bookings',
      },
      {
        to: '/admin/home-visits/settings',
        permission: 'home_visits.manage',
        label: 'Settings',
        icon: Settings,
        keywords: 'home visit settings fee schedule area slots notice',
      },
    ],
  },

  {
    to: '/admin/lab-queue',
    permission: 'lab_orders.view',
    label: 'Lab queue',
    icon: Syringe,
    section: 'Lab & Diagnostics',
    keywords: 'phlebotomy sample collection ticket waiting checked in blood',
  },
  {
    to: '/admin/lab-orders',
    permission: 'lab_orders.view',
    label: 'Lab orders',
    mobileLabel: 'Lab',
    icon: TestTubes,
    section: 'Lab & Diagnostics',
    keywords: 'tests reports samples diagnostics',
  },
  {
    to: '/admin/diagnostics',
    permission: 'diagnostics.manage',
    label: 'Test catalogue',
    icon: FlaskConical,
    section: 'Lab & Diagnostics',
    keywords: 'lab tests prices catalog diagnostics',
  },

  {
    to: '/admin/home-collections',
    permission: 'home_collection.view',
    label: 'Home collection',
    icon: HousePlus,
    section: 'Home Collection',
    keywords: 'sample collection home visit phlebotomist technician pin code slots refunds',
  },
  {
    to: '/admin/home-collections/samples',
    permission: 'home_collection.view',
    label: 'Collection samples',
    icon: TestTubes,
    section: 'Home Collection',
    keywords: 'lab samples receive processing reject recollection home collection',
  },
  {
    to: '/admin/home-collections/reports',
    permission: 'home_collection.view',
    label: 'Reports to release',
    icon: ClipboardCheck,
    section: 'Home Collection',
    keywords: 'release upload reports lab home collection',
  },
  {
    to: '/admin/home-collections/technicians',
    permission: 'home_collection.view',
    label: 'Technicians',
    icon: UserCog,
    section: 'Home Collection',
    keywords: 'phlebotomist staff duty hours leaves home collection',
  },
  {
    to: '/admin/home-collections/settings',
    permission: 'home_collection.view',
    label: 'Settings',
    icon: Settings,
    section: 'Home Collection',
    keywords: 'slots time windows capacity working days pincodes home collection',
  },

  {
    to: '/admin/patients',
    permission: 'patients.view',
    label: 'Patients',
    icon: Users,
    section: 'Patients & Members',
    keywords: 'people users registered',
  },
  {
    to: '/admin/leads',
    permission: 'leads.view',
    label: 'Incomplete bookings',
    icon: PhoneOutgoing,
    section: 'Patients & Members',
    keywords: 'leads abandoned unfinished drop off call back not paid enquiries',
  },
  {
    to: '/admin/members',
    permission: 'memberships.view',
    label: 'Members',
    icon: IdCard,
    section: 'Patients & Members',
    keywords: 'memberships subscribers check-ups',
  },
  {
    to: '/admin/memberships',
    permission: 'memberships.manage',
    label: 'Membership plans',
    icon: BadgePercent,
    section: 'Patients & Members',
    keywords: 'benefits discounts packages subscriptions',
  },
  {
    to: '/admin/support',
    permission: 'support.manage',
    label: 'Support chat',
    icon: MessagesSquare,
    section: 'Patients & Members',
    keywords: 'messages contact us inbox enquiries help',
  },

  {
    to: '/admin/payments',
    permission: 'payments.view',
    label: 'Payments',
    mobileLabel: 'Payments',
    icon: Wallet,
    section: 'Finance & Reports',
    keywords: 'revenue receipts billing collections money cash upi card razorpay',
  },
  {
    to: '/admin/reports',
    permission: 'reports.view',
    label: 'Reports',
    icon: ChartColumn,
    section: 'Finance & Reports',
    keywords: 'analytics statistics charts csv excel export download',
  },

  {
    to: '/admin/announcements',
    permission: 'content.manage',
    label: 'Announcements & offers',
    icon: Megaphone,
    section: 'Website & Content',
    keywords: 'notices alerts offers promotions health camps discounts strip home page website',
  },
  {
    to: '/admin/banners',
    permission: 'content.manage',
    label: 'Home banners',
    icon: GalleryHorizontalEnd,
    section: 'Website & Content',
    keywords: 'carousel slider slides offers promotions app home mobile images',
  },
  {
    to: '/admin/blogs',
    permission: 'content.manage',
    label: 'Blogs',
    icon: Newspaper,
    section: 'Website & Content',
    keywords: 'articles health insights tips posts news website writing',
  },
  {
    to: '/admin/about',
    permission: 'content.manage',
    label: 'About us page',
    icon: Info,
    section: 'Website & Content',
    keywords: 'website history vision mission values facilities infrastructure achievements gallery photos',
  },
  {
    to: '/admin/reviews',
    permission: 'content.manage',
    label: 'Patient reviews',
    icon: Star,
    section: 'Website & Content',
    keywords: 'testimonials ratings feedback website home',
  },
  {
    to: '/admin/faqs',
    permission: 'content.manage',
    label: 'FAQs',
    icon: MessageCircleQuestion,
    section: 'Website & Content',
    keywords: 'questions answers website help frequently asked',
  },
  {
    to: '/admin/newsletter',
    permission: 'content.manage',
    label: 'Newsletter',
    icon: Mail,
    section: 'Website & Content',
    keywords: 'subscribers emails mailing list sign ups',
  },

  {
    to: '/admin/branches',
    permission: 'doctors.manage',
    label: 'Branches',
    icon: Building2,
    section: 'Administration & Setup',
    keywords: 'locations clinics centres centers',
  },
  {
    to: '/admin/users',
    permission: 'users.view',
    label: 'Staff accounts',
    icon: ShieldCheck,
    section: 'Administration & Setup',
    keywords: 'users admins staff accounts logins receptionist technician accountant',
  },
  {
    to: '/admin/roles',
    permission: 'users.view',
    label: 'Roles & permissions',
    icon: KeyRound,
    section: 'Administration & Setup',
    keywords: 'access rbac rights privileges super admin',
  },
  {
    to: '/admin/notification-log',
    permission: 'settings.manage',
    label: 'Notification log',
    icon: BellRing,
    section: 'Administration & Setup',
    keywords: 'notifications email push sms whatsapp failed sent delivery retry resend log',
  },
  {
    to: '/admin/settings',
    permission: 'settings.manage',
    label: 'Settings',
    icon: Settings,
    section: 'Administration & Setup',
    keywords: 'configuration preferences appointment validity days missed check in',
  },
];

/**
 * Admin pages every staff account may open whatever its role, reached from the header rather
 * than the sidebar: their own notifications (new bookings, cancellations, reviews…).
 */
export const ADMIN_NOTIFICATIONS_PATH = '/admin/notifications';
export const OPEN_ADMIN_PAGES: NavItem[] = [
  { to: ADMIN_NOTIFICATIONS_PATH, label: 'Notifications', icon: Bell },
];
