import { createBrowserRouter, type RouteObject } from 'react-router';

import { ComingSoon, RouteError } from '@/components/feedback';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { AppAuthLayout } from '@/layouts/AppAuthLayout';
import { AppLayout } from '@/layouts/AppLayout';
import { adminNav, type NavItem } from '@/layouts/navigation';
import { ContainedPage, SiteLayout } from '@/layouts/SiteLayout';

import { MovedToApp } from './MovedToApp';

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
      // ── Hospital website (public): http://localhost:5173/ ─────────────────
      {
        element: <SiteLayout />,
        children: [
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
                  Component: (await import('@/features/site/pages/SiteLabTestsPage')).SiteLabTestsPage,
                }),
              },
              {
                path: '/membership',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/SiteMembershipPage')).SiteMembershipPage,
                }),
              },
              {
                path: '/contact',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/ContactPage')).ContactPage,
                }),
              },
            ],
          },
        ],
      },
      // Older patient links (before the app moved to /app) keep working.
      ...['login', 'register', 'book', 'appointments', 'lab-orders', 'billing', 'profile'].map((path) => ({
        path: `/${path}`,
        element: <MovedToApp path={`/app/${path}`} />,
      })),
      { path: '/account', element: <MovedToApp path="/app" /> },

      // ── Patient app (phone-first): http://localhost:5173/app ──────────────
      {
        element: <GuestOnly />,
        children: [
          {
            element: <AppAuthLayout />,
            children: [
              {
                path: '/app/login',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/LoginPage')).LoginPage,
                }),
              },
              {
                path: '/app/register',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/RegisterPage')).RegisterPage,
                }),
              },
            ],
          },
        ],
      },
      {
        element: <RequireAuth roles={['patient']} loginPath="/app/login" />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                path: '/app',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/PatientDashboardPage'))
                    .PatientDashboardPage,
                }),
              },
              {
                path: '/app/book',
                lazy: async () => ({
                  Component: (await import('@/features/appointments/pages/BookAppointmentPage'))
                    .BookAppointmentPage,
                }),
              },
              {
                path: '/app/appointments',
                lazy: async () => ({
                  Component: (await import('@/features/appointments/pages/MyAppointmentsPage'))
                    .MyAppointmentsPage,
                }),
              },
              {
                path: '/app/lab-orders',
                lazy: async () => ({
                  Component: (await import('@/features/lab-orders/pages/MyLabOrdersPage')).MyLabOrdersPage,
                }),
              },
              {
                path: '/app/tests',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/LabTestsPage')).LabTestsPage,
                }),
              },
              {
                path: '/app/membership',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/MembershipPage')).MembershipPage,
                }),
              },
              {
                path: '/app/billing',
                lazy: async () => ({
                  Component: (await import('@/features/payments/pages/BillingPage')).BillingPage,
                }),
              },
              {
                path: '/app/profile',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/ProfilePage')).ProfilePage,
                }),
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
            element: <AuthLayout />,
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
              {
                path: '/admin/support',
                lazy: async () => ({
                  Component: (await import('@/features/support/pages/SupportInboxPage')).SupportInboxPage,
                }),
              },
              {
                path: '/admin/newsletter',
                lazy: async () => ({
                  Component: (await import('@/features/newsletter/pages/SubscribersPage')).SubscribersPage,
                }),
              },
              {
                path: '/admin/faqs',
                lazy: async () => ({
                  Component: (await import('@/features/faqs/pages/FaqsPage')).FaqsPage,
                }),
              },
              {
                path: '/admin/settings',
                lazy: async () => ({
                  Component: (await import('@/features/settings/pages/SettingsPage')).SettingsPage,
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
