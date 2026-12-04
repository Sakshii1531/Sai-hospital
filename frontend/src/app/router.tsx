import { createBrowserRouter, type RouteObject } from 'react-router';

import { ComingSoon, RouteError } from '@/components/feedback';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { AccountLayout } from '@/layouts/AccountLayout';
import { adminNav, type NavItem } from '@/layouts/navigation';
import { ContainedPage, SiteLayout } from '@/layouts/SiteLayout';

/** Routes for nav entries whose module isn't built yet. */
const comingSoonRoutes = (nav: NavItem[]): RouteObject[] =>
  nav
    .filter((item) => item.comingSoon)
    .map((item) => ({ path: item.to, element: <ComingSoon title={item.label} /> }));

// Pages are lazy-loaded: each one is its own bundle chunk.
export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      // ── Patient website: http://localhost:5173/ ───────────────────────────
      {
        element: <GuestOnly />,
        children: [
          {
            element: <AuthLayout />,
            children: [
              {
                path: '/login',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/LoginPage')).LoginPage,
                }),
              },
              {
                path: '/register',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/RegisterPage')).RegisterPage,
                }),
              },
            ],
          },
        ],
      },
      {
        element: <SiteLayout />,
        children: [
          // Public pages: anyone can browse.
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/site/pages/HomePage')).HomePage }),
          },
          {
            element: <ContainedPage />,
            children: [
              {
                path: '/doctors',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/FindDoctorPage')).FindDoctorPage,
                }),
              },
              {
                path: '/tests',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/LabTestsPage')).LabTestsPage,
                }),
              },
              {
                path: '/membership',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/MembershipPage')).MembershipPage,
                }),
              },
              {
                path: '/contact',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/ContactPage')).ContactPage,
                }),
              },
              // Signed-in patients only.
              {
                element: <RequireAuth roles={['patient']} loginPath="/login" />,
                children: [
                  {
                    path: '/book',
                    lazy: async () => ({
                      Component: (await import('@/features/appointments/pages/BookAppointmentPage'))
                        .BookAppointmentPage,
                    }),
                  },
                  {
                    element: <AccountLayout />,
                    children: [
                      {
                        path: '/account',
                        lazy: async () => ({
                          Component: (await import('@/features/patient/pages/PatientDashboardPage'))
                            .PatientDashboardPage,
                        }),
                      },
                      {
                        path: '/appointments',
                        lazy: async () => ({
                          Component: (await import('@/features/appointments/pages/MyAppointmentsPage'))
                            .MyAppointmentsPage,
                        }),
                      },
                      {
                        path: '/lab-orders',
                        lazy: async () => ({
                          Component: (await import('@/features/lab-orders/pages/MyLabOrdersPage'))
                            .MyLabOrdersPage,
                        }),
                      },
                      {
                        path: '/billing',
                        lazy: async () => ({
                          Component: (await import('@/features/payments/pages/BillingPage')).BillingPage,
                        }),
                      },
                      {
                        path: '/profile',
                        lazy: async () => ({
                          Component: (await import('@/features/patient/pages/ProfilePage')).ProfilePage,
                        }),
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },

      // ── Admin panel: http://localhost:5173/admin ──────────────────────────
      {
        element: <GuestOnly />,
        children: [
          {
            element: <AuthLayout variant="admin" />,
            children: [
              {
                path: '/admin/login',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/AdminLoginPage')).AdminLoginPage,
                }),
              },
            ],
          },
        ],
      },
      {
        element: <RequireAuth roles={['admin']} loginPath="/admin/login" />,
        children: [
          {
            element: <AdminLayout />,
            children: [
              {
                path: '/admin',
                lazy: async () => ({
                  Component: (await import('@/features/dashboard/pages/AdminDashboardPage'))
                    .AdminDashboardPage,
                }),
              },
              {
                path: '/admin/appointments',
                lazy: async () => ({
                  Component: (await import('@/features/appointments/pages/AppointmentsPage'))
                    .AppointmentsPage,
                }),
              },
              {
                path: '/admin/patients',
                lazy: async () => ({
                  Component: (await import('@/features/users/pages/PatientsPage')).PatientsPage,
                }),
              },
              {
                path: '/admin/doctors',
                lazy: async () => ({
                  Component: (await import('@/features/doctors/pages/DoctorsPage')).DoctorsPage,
                }),
              },
              {
                path: '/admin/departments',
                lazy: async () => ({
                  Component: (await import('@/features/departments/pages/DepartmentsPage')).DepartmentsPage,
                }),
              },
              {
                path: '/admin/branches',
                lazy: async () => ({
                  Component: (await import('@/features/branches/pages/BranchesPage')).BranchesPage,
                }),
              },
              {
                path: '/admin/diagnostics',
                lazy: async () => ({
                  Component: (await import('@/features/diagnostics/pages/DiagnosticsPage')).DiagnosticsPage,
                }),
              },
              {
                path: '/admin/memberships',
                lazy: async () => ({
                  Component: (await import('@/features/memberships/pages/MembershipPlansPage'))
                    .MembershipPlansPage,
                }),
              },
              {
                path: '/admin/users',
                lazy: async () => ({
                  Component: (await import('@/features/users/pages/UsersPage')).UsersPage,
                }),
              },
              {
                path: '/admin/lab-orders',
                lazy: async () => ({
                  Component: (await import('@/features/lab-orders/pages/LabOrdersPage')).LabOrdersPage,
                }),
              },
              {
                path: '/admin/members',
                lazy: async () => ({
                  Component: (await import('@/features/memberships/pages/MembersPage')).MembersPage,
                }),
              },
              {
                path: '/admin/payments',
                lazy: async () => ({
                  Component: (await import('@/features/payments/pages/PaymentsPage')).PaymentsPage,
                }),
              },
              ...comingSoonRoutes(adminNav),
            ],
          },
        ],
      },
    ],
  },
]);
