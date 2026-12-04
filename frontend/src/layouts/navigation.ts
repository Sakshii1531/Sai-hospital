import {
  BedDouble,
  CalendarDays,
  CreditCard,
  FileText,
  House,
  LayoutDashboard,
  Pill,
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
}

export const patientNav: NavItem[] = [
  { to: '/', label: 'Dashboard', mobileLabel: 'Home', icon: House },
  { to: '/book', label: 'Book appointment', mobileLabel: 'Book', icon: CalendarDays },
  { to: '/reports', label: 'Lab reports', mobileLabel: 'Reports', icon: FileText, comingSoon: true },
  { to: '/prescriptions', label: 'Prescriptions', icon: Pill, comingSoon: true },
  { to: '/billing', label: 'Bills & payments', icon: CreditCard, comingSoon: true },
  { to: '/profile', label: 'My profile', mobileLabel: 'Profile', icon: User, comingSoon: true },
];

export const adminNav: NavItem[] = [
  { to: '/admin', label: 'Dashboard', mobileLabel: 'Overview', icon: LayoutDashboard },
  {
    to: '/admin/appointments',
    label: 'Appointments',
    mobileLabel: 'Appts',
    icon: CalendarDays,
    comingSoon: true,
  },
  { to: '/admin/patients', label: 'Patients', icon: Users, comingSoon: true },
  { to: '/admin/doctors', label: 'Doctors & staff', icon: Stethoscope, comingSoon: true },
  { to: '/admin/beds', label: 'Wards & beds', mobileLabel: 'Beds', icon: BedDouble, comingSoon: true },
  { to: '/admin/billing', label: 'Billing', icon: Wallet, comingSoon: true },
  { to: '/admin/users', label: 'User accounts', mobileLabel: 'Users', icon: ShieldCheck },
  { to: '/admin/settings', label: 'Settings', icon: Settings, comingSoon: true },
];
