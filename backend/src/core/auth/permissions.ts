/**
 * Every permission an admin-panel role can be given. Roles (stored in the database) hold a list
 * of these keys; routes check them with `requirePermission(...)`, never role names.
 *
 * Adding a permission: add it here (in the right group), use it on the routes, and gate the admin
 * panel's page with the same key. The Super Admin role always has every permission, new ones included.
 */
export const PERMISSION_GROUPS = [
  {
    module: 'dashboard',
    label: 'Dashboard',
    permissions: [{ key: 'dashboard.view', label: 'View the dashboard' }],
  },
  {
    module: 'front_desk',
    label: 'Front desk (reception)',
    permissions: [
      {
        // Never combined with other permissions (see roleService): those show every branch.
        key: 'front_desk.use',
        label:
          "Work at the front desk of one branch: today's arrivals, walk-ins, check-in and counter payments",
      },
    ],
  },
  {
    module: 'appointments',
    label: 'Appointments & queue',
    permissions: [
      { key: 'appointments.view', label: 'View appointments and the live queue' },
      { key: 'appointments.manage', label: 'Book, reschedule, check in and call patients' },
    ],
  },
  {
    module: 'leads',
    label: 'Leads (unfinished bookings)',
    permissions: [
      { key: 'leads.view', label: 'View people who started booking but did not finish' },
      { key: 'leads.manage', label: 'Mark them contacted or closed, and add notes' },
    ],
  },
  {
    module: 'teleconsult',
    label: 'Video consultations',
    permissions: [
      { key: 'teleconsult.view', label: 'View all video consultations' },
      {
        key: 'teleconsult.manage',
        label: 'Reschedule, cancel and refund video consultations; mark a doctor unavailable',
      },
      {
        key: 'teleconsult.conduct',
        label:
          'See own patients: live queue, medical history, prescriptions and video consultations (accounts linked to a doctor)',
      },
    ],
  },
  {
    module: 'home_visits',
    label: 'Doctor home visits',
    permissions: [
      { key: 'home_visits.view', label: 'View the Home visits queue: patients, addresses and visit status' },
      {
        key: 'home_visits.manage',
        label:
          'Approve routes, update visit status, reschedule, cancel and refund home visits; home-visit settings',
      },
    ],
  },
  {
    module: 'lab_orders',
    label: 'Lab orders',
    permissions: [
      { key: 'lab_orders.view', label: 'View lab orders and reports' },
      { key: 'lab_orders.manage', label: 'Create orders, update status, upload reports' },
    ],
  },
  {
    module: 'home_collection',
    label: 'Home collection',
    permissions: [
      { key: 'home_collection.view', label: 'View bookings, samples and refunds' },
      { key: 'home_collection.manage', label: 'Approve, assign, run visits, samples, reports and refunds' },
    ],
  },
  {
    module: 'diagnostics',
    label: 'Test catalogue',
    permissions: [{ key: 'diagnostics.manage', label: 'Add and edit diagnostic tests' }],
  },
  {
    module: 'patients',
    label: 'Patients',
    permissions: [{ key: 'patients.view', label: 'View patient accounts' }],
  },
  {
    module: 'memberships',
    label: 'Memberships',
    permissions: [
      { key: 'memberships.view', label: 'View members' },
      { key: 'memberships.manage', label: 'Sell memberships and edit plans' },
    ],
  },
  {
    module: 'doctors',
    label: 'Doctors, departments & branches',
    permissions: [{ key: 'doctors.manage', label: 'Add and edit doctors, departments and branches' }],
  },
  {
    module: 'payments',
    label: 'Payments',
    permissions: [
      { key: 'payments.view', label: 'View payments, revenue and receipts' },
      { key: 'payments.manage', label: 'Record counter payments' },
    ],
  },
  {
    module: 'reports',
    label: 'Reports',
    permissions: [{ key: 'reports.view', label: 'View and export reports' }],
  },
  {
    module: 'support',
    label: 'Support chat',
    permissions: [{ key: 'support.manage', label: 'Read and reply to support chats' }],
  },
  {
    module: 'content',
    label: 'Website content',
    permissions: [
      { key: 'content.manage', label: 'FAQs, banners, blogs, about page, reviews and newsletter' },
    ],
  },
  {
    module: 'users',
    label: 'Staff & roles',
    permissions: [
      { key: 'users.view', label: 'View staff accounts' },
      { key: 'users.manage', label: 'Create and edit staff accounts' },
      { key: 'roles.manage', label: 'Create and edit roles and their permissions' },
    ],
  },
  {
    module: 'settings',
    label: 'Settings',
    permissions: [{ key: 'settings.manage', label: 'Change hospital settings' }],
  },
] as const;

type Group = (typeof PERMISSION_GROUPS)[number];
export type Permission = Group['permissions'][number]['key'];

export const PERMISSIONS = PERMISSION_GROUPS.flatMap((group) => group.permissions.map((p) => p.key)) as [
  Permission,
  ...Permission[],
];

const known = new Set<string>(PERMISSIONS);
export const isPermission = (value: string): value is Permission => known.has(value);
