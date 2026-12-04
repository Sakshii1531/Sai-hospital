import { createBrowserRouter, type RouteObject } from 'react-router';

import { ComingSoon, RouteError } from '@/components/feedback';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { adminNav, patientNav, type NavItem } from '@/layouts/navigation';
import { PatientLayout } from '@/layouts/PatientLayout';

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
      // ── Patient app: http://localhost:5173/ ───────────────────────────────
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
        element: <RequireAuth roles={['patient']} loginPath="/login" />,
        children: [
          {
            element: <PatientLayout />,
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/PatientDashboardPage'))
                    .PatientDashboardPage,
                }),
              },
              {
                path: '/book',
                lazy: async () => ({
                  Component: (await import('@/features/patient/pages/BookAppointmentPage'))
                    .BookAppointmentPage,
                }),
              },
              ...comingSoonRoutes(patientNav),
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
                  Component: (await import('@/features/admin/pages/AdminDashboardPage')).AdminDashboardPage,
                }),
              },
              {
                path: '/admin/users',
                lazy: async () => ({
                  Component: (await import('@/features/users/pages/UsersPage')).UsersPage,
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
