import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';

import { ComingSoon, RouteError } from '@/components/feedback';
import { GuestOnly, RequireAuth } from '@/features/auth';
import { AdminPermissionGate } from '@/layouts/AdminPermissionGate';
import { AuthLayout } from '@/layouts/AuthLayout';
import { useIsAppMode } from '@/hooks/use-installed-app';
import { AccountFrame, AccountLayout, ActionFrame } from '@/layouts/AccountLayout';
import { AppAuthLayout } from '@/layouts/AppAuthLayout';
import { CheckoutLayout } from '@/layouts/CheckoutLayout';
import { adminNav, type NavItem } from '@/layouts/navigation';
import { ContainedPage, SiteLayout } from '@/layouts/SiteLayout';
import { enterPath } from '@/lib/api-client';

import { Moved } from './Moved';
import { RouteMeta } from './route-meta';

/** Old patient URLs and where those pages live now. */
const MOVED: Record<string, string> = {
  '/admin/my-day': '/admin/my-patients',
  '/app': '/my-account',
  '/app/login': '/login',
  '/app/register': '/register',
  '/app/book': '/book-appointment',
  '/app/appointments': '/my-appointments',
  '/app/lab-orders': '/my-reports',
  '/app/tests': '/order-tests',
  '/app/membership': '/my-membership',
  '/app/billing': '/my-bills',
  '/app/profile': '/my-profile',
  '/account': '/my-account',
  '/book': '/book-appointment',
  '/appointments': '/my-appointments',
  '/lab-orders': '/my-reports',
  '/billing': '/my-bills',
  '/profile': '/my-profile',
};

/** Routes for nav entries whose module isn't built yet. */
const comingSoonRoutes = (nav: NavItem[]): RouteObject[] =>
  nav
    .filter((item) => item.comingSoon)
    .map((item) => ({ path: item.to, element: <ComingSoon title={item.label} /> }));

// Pages are lazy-loaded: each one is its own bundle chunk.
export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    // Every page's title and search description.
    element: <RouteMeta />,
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
                path: '/about',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/AboutPage')).AboutPage,
                }),
              },
              {
                path: '/contact',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/ContactPage')).ContactPage,
                }),
              },
              {
                path: '/blogs',
                lazy: async () => ({
                  Component: (await import('@/features/site/pages/BlogsPage')).BlogsPage,
                }),
              },
              {
                path: '/privacy',
                lazy: async () => ({
                  Component: (await import('@/features/legal/pages/LegalPage')).PrivacyPage,
                }),
              },
              {
                path: '/terms',
                lazy: async () => ({
                  Component: (await import('@/features/legal/pages/LegalPage')).TermsPage,
                }),
              },
              {
                path: '/account-deleted',
                lazy: async () => ({
                  Component: (await import('@/features/account/pages/AccountDeletedPage')).AccountDeletedPage,
                }),
              },
            ],
          },
          {
            // The mobile app's Profile tab (account pages, sign in, install…). Desktop: redirects.
            path: '/me',
            lazy: async () => ({
              Component: (await import('@/features/site/pages/ProfileHubPage')).ProfileHubPage,
            }),
          },
          {
            // One article: a full-width hero, so outside the contained pages.
            path: '/blogs/:slug',
            lazy: async () => ({
              Component: (await import('@/features/blogs/pages/BlogArticlePage')).BlogArticlePage,
            }),
          },
          {
            // The mobile app's Help & FAQs screen (from Profile). Desktop: the home page's FAQs.
            path: '/faqs',
            lazy: async () => ({
              Component: (await import('@/features/site/pages/HelpPage')).HelpPage,
            }),
          },
        ],
      },
      // ── Sign in and registration: http://localhost:5173/login ─────────────
      {
        element: <GuestOnly />,
        children: [
          {
            element: <AppAuthLayout />,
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
              {
                path: '/forgot-password',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/ForgotPasswordPage')).ForgotPasswordPage,
                }),
              },
            ],
          },
        ],
      },
      // The emailed reset link works whether or not someone is signed in on this browser.
      {
        element: <AppAuthLayout />,
        children: [
          {
            path: '/reset-password',
            lazy: async () => ({
              Component: (await import('@/features/auth/pages/ResetPasswordPage')).ResetPasswordPage,
            }),
          },
        ],
      },

      // Booking: open to visitors, who sign in only before paying.
      {
        element: <AccountLayout />,
        children: [
          {
            element: <ActionFrame />,
            children: [
              {
                path: '/book-appointment',
                lazy: async () => ({
                  Component: (await import('@/features/appointments/pages/BookAppointmentPage'))
                    .BookAppointmentPage,
                }),
              },
            ],
          },
        ],
      },

      // ── A patient's own pages: http://localhost:5173/my-profile ───────────
      // Part of the website in a browser; the app layout inside the installed app.
      {
        element: <RequireAuth roles={['patient']} loginPath="/login" />,
        children: [
          {
            // The test payment gateway (no Razorpay keys, outside production): a full screen of its own.
            path: '/pay/gateway/:paymentId',
            lazy: async () => ({
              Component: (await import('@/features/payments/pages/MockGatewayPage')).MockGatewayPage,
            }),
          },
          {
            // Checkout: a focused page without the website menu (see CheckoutLayout).
            element: <CheckoutLayout />,
            children: [
              {
                // Pay for an item: right after booking a visit, or from "Pay" on an unpaid one.
                path: '/pay/:purpose/:referenceId',
                lazy: async () => ({
                  Component: (await import('@/features/payments/pages/PayPage')).PayPage,
                }),
              },
            ],
          },
          {
            element: <AccountLayout />,
            children: [
              {
                element: <AccountFrame />,
                children: [
                  {
                    // The health dashboard in the app (phones, tablets, installed app); on the
                    // desktop website the header's "My account" menu replaces it: the profile.
                    path: '/my-account',
                    lazy: async () => {
                      const { PatientDashboardPage } =
                        await import('@/features/patient/pages/PatientDashboardPage');
                      return {
                        Component: function MyAccount() {
                          return useIsAppMode() ? (
                            <PatientDashboardPage />
                          ) : (
                            <Navigate to="/my-profile" replace />
                          );
                        },
                      };
                    },
                  },
                  {
                    path: '/my-profile',
                    lazy: async () => ({
                      Component: (await import('@/features/patient/pages/ProfilePage')).ProfilePage,
                    }),
                  },
                  {
                    path: '/my-family',
                    lazy: async () => ({
                      Component: (await import('@/features/family/pages/FamilyPage')).FamilyPage,
                    }),
                  },
                  {
                    path: '/my-notifications',
                    lazy: async () => ({
                      Component: (await import('@/features/inbox/pages/NotificationsPage')).NotificationsPage,
                    }),
                  },
                  {
                    path: '/my-bills',
                    lazy: async () => ({
                      Component: (await import('@/features/payments/pages/BillingPage')).BillingPage,
                    }),
                  },
                ],
              },
              // Service pages & booking actions: their own full-width page, without the account sidebar.
              {
                element: <ActionFrame />,
                children: [
                  {
                    path: '/my-membership',
                    lazy: async () => ({
                      Component: (await import('@/features/patient/pages/MembershipPage')).MembershipPage,
                    }),
                  },
                  {
                    path: '/my-appointments',
                    lazy: async () => ({
                      Component: (await import('@/features/appointments/pages/MyAppointmentsPage'))
                        .MyAppointmentsPage,
                    }),
                  },
                  {
                    path: '/my-appointments/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/appointments/pages/VisitPage')).VisitPage,
                    }),
                  },
                  {
                    // A doctor visit and lab tests booked together: both parts, live.
                    path: '/my-bookings/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/combined-booking/pages/BookingPage')).BookingPage,
                    }),
                  },
                  {
                    path: '/my-reports',
                    lazy: async () => ({
                      Component: (await import('@/features/lab-orders/pages/MyLabOrdersPage'))
                        .MyLabOrdersPage,
                    }),
                  },
                  {
                    path: '/my-home-collections',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/MyHomeCollectionsPage'))
                        .MyHomeCollectionsPage,
                    }),
                  },
                  {
                    path: '/my-home-collections/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/HomeCollectionDetailPage'))
                        .HomeCollectionDetailPage,
                    }),
                  },
                  {
                    path: '/my-home-visits',
                    lazy: async () => ({
                      Component: (await import('@/features/home-visits/pages/MyHomeVisitsPage'))
                        .MyHomeVisitsPage,
                    }),
                  },
                  {
                    path: '/my-home-visits/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/home-visits/pages/HomeVisitDetailPage'))
                        .HomeVisitDetailPage,
                    }),
                  },
                  {
                    path: '/my-consultations',
                    lazy: async () => ({
                      Component: (await import('@/features/teleconsult/pages/MyConsultationsPage'))
                        .MyConsultationsPage,
                    }),
                  },
                  {
                    path: '/my-consultations/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/teleconsult/pages/ConsultationDetailPage'))
                        .ConsultationDetailPage,
                    }),
                  },
                  {
                    // After booking a doctor: add lab tests to the same bill?
                    path: '/book-appointment/:appointmentId/tests',
                    lazy: async () => ({
                      Component: (await import('@/features/combined-booking/pages/AddTestsPage'))
                        .AddTestsPage,
                    }),
                  },
                  {
                    // After ordering lab tests: book a doctor on the same bill?
                    path: '/order-tests/:orderId/doctor',
                    lazy: async () => ({
                      Component: (await import('@/features/combined-booking/pages/AddDoctorPage'))
                        .AddDoctorPage,
                    }),
                  },
                  {
                    // Checkout for one membership plan ("Join" on a plan): summary, then payment.
                    path: '/membership/join/:planId',
                    lazy: async () => ({
                      Component: (await import('@/features/memberships/pages/JoinMembershipPage'))
                        .JoinMembershipPage,
                    }),
                  },
                  {
                    path: '/pay/result/:paymentId',
                    lazy: async () => ({
                      Component: (await import('@/features/payments/pages/PaymentResultPage'))
                        .PaymentResultPage,
                    }),
                  },
                  {
                    // Online and hospital bookings now share one page.
                    path: '/video-consult/book',
                    element: <Navigate to="/book-appointment?type=online" replace />,
                  },
                  {
                    // The call: device check, waiting room, the doctor.
                    path: '/my-consultations/:id/room',
                    lazy: async () => ({
                      Component: (await import('@/features/teleconsult/pages/ConsultationRoomPage'))
                        .ConsultationRoomPage,
                    }),
                  },
                  {
                    path: '/home-collection/book',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/BookHomeCollectionPage'))
                        .BookHomeCollectionPage,
                    }),
                  },
                  {
                    path: '/order-tests',
                    lazy: async () => ({
                      Component: (await import('@/features/patient/pages/LabTestsPage')).LabTestsPage,
                    }),
                  },
                ],
              },
            ],
          },
        ],
      },

      // A membership card's QR code: public check, or the full record for staff signed in.
      {
        path: '/verify/member/:memberNo',
        lazy: async () => ({
          Component: (await import('@/features/memberships/pages/VerifyMemberPage')).VerifyMemberPage,
        }),
      },

      // Older links (/app/…, and /book, /profile… from before that) keep working.
      ...Object.entries(MOVED).map(([from, to]) => ({ path: from, element: <Moved to={to} /> })),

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
            // Its own chunk: patients and visitors never load the admin panel's frame.
            lazy: async () => ({ Component: (await import('@/layouts/AdminLayout')).AdminLayout }),
            children: [
              {
                // Each page needs its sidebar item's permission (see navigation.ts).
                element: <AdminPermissionGate />,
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
                    path: '/admin/home-visits',
                    lazy: async () => ({
                      Component: (await import('@/features/home-visits/pages/admin/HomeVisitsQueuePage'))
                        .HomeVisitsQueuePage,
                    }),
                  },
                  {
                    path: '/admin/home-visits/settings',
                    lazy: async () => ({
                      Component: (await import('@/features/home-visits/pages/admin/HomeVisitSettingsPage'))
                        .HomeVisitSettingsPage,
                    }),
                  },
                  {
                    path: '/admin/home-visits/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/home-visits/pages/admin/AdminHomeVisitPage'))
                        .AdminHomeVisitPage,
                    }),
                  },
                  {
                    path: '/admin/consultations',
                    lazy: async () => ({
                      Component: (await import('@/features/teleconsult/pages/admin/AdminConsultationsPage'))
                        .AdminConsultationsPage,
                    }),
                  },
                  {
                    path: '/admin/consultations/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/teleconsult/pages/admin/AdminConsultationPage'))
                        .AdminConsultationPage,
                    }),
                  },
                  {
                    path: '/admin/reports',
                    lazy: async () => ({
                      Component: (await import('@/features/reports/pages/ReportsPage')).ReportsPage,
                    }),
                  },
                  {
                    path: '/admin/front-desk',
                    lazy: async () => ({
                      Component: (await import('@/features/front-desk/pages/FrontDeskPage')).FrontDeskHome,
                    }),
                  },
                  {
                    path: '/admin/front-desk/:branchId',
                    lazy: async () => ({
                      Component: (await import('@/features/front-desk/pages/FrontDeskPage')).FrontDeskPage,
                    }),
                  },
                  {
                    path: '/admin/my-patients',
                    lazy: async () => ({
                      Component: (await import('@/features/appointments/pages/DoctorDayPage')).DoctorDayPage,
                    }),
                  },
                  {
                    path: '/admin/leads',
                    lazy: async () => ({
                      Component: (await import('@/features/leads/pages/LeadsPage')).LeadsPage,
                    }),
                  },
                  {
                    path: '/admin/queue',
                    lazy: async () => ({
                      Component: (await import('@/features/appointments/pages/QueuePage')).QueuePage,
                    }),
                  },
                  {
                    path: '/admin/patients',
                    lazy: async () => ({
                      Component: (await import('@/features/users/pages/PatientsPage')).PatientsPage,
                    }),
                  },
                  {
                    path: '/admin/patients/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/users/pages/PatientProfilePage'))
                        .PatientProfilePage,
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
                      Component: (await import('@/features/departments/pages/DepartmentsPage'))
                        .DepartmentsPage,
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
                      Component: (await import('@/features/diagnostics/pages/DiagnosticsPage'))
                        .DiagnosticsPage,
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
                    path: '/admin/lab-queue',
                    lazy: async () => ({
                      Component: (await import('@/features/lab-orders/pages/LabQueuePage')).LabQueuePage,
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
                    path: '/admin/home-collections',
                    lazy: async () => ({
                      Component: (
                        await import('@/features/home-collection/pages/admin/HomeCollectionsAdminPage')
                      ).HomeCollectionsAdminPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/technicians',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/admin/TechniciansPage'))
                        .TechniciansPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/refunds',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/admin/RefundsPage'))
                        .RefundsPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/settings',
                    lazy: async () => ({
                      Component: (
                        await import('@/features/home-collection/pages/admin/HomeCollectionSettingsPage')
                      ).HomeCollectionSettingsPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/:id',
                    lazy: async () => ({
                      Component: (
                        await import('@/features/home-collection/pages/admin/AdminBookingDetailPage')
                      ).AdminBookingDetailPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/samples',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/admin/SamplesPage'))
                        .SamplesPage,
                    }),
                  },
                  {
                    path: '/admin/home-collections/reports',
                    lazy: async () => ({
                      Component: (await import('@/features/home-collection/pages/admin/ReportsToReleasePage'))
                        .ReportsToReleasePage,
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
                      Component: (await import('@/features/newsletter/pages/SubscribersPage'))
                        .SubscribersPage,
                    }),
                  },
                  {
                    path: '/admin/faqs',
                    lazy: async () => ({
                      Component: (await import('@/features/faqs/pages/FaqsPage')).FaqsPage,
                    }),
                  },
                  {
                    path: '/admin/blogs',
                    lazy: async () => ({
                      Component: (await import('@/features/blogs/pages/BlogsAdminPage')).BlogsAdminPage,
                    }),
                  },
                  {
                    path: '/admin/blogs/new',
                    lazy: async () => ({
                      Component: (await import('@/features/blogs/pages/BlogEditorPage')).BlogEditorPage,
                    }),
                  },
                  {
                    path: '/admin/blogs/:id',
                    lazy: async () => ({
                      Component: (await import('@/features/blogs/pages/BlogEditorPage')).BlogEditorPage,
                    }),
                  },
                  {
                    path: '/admin/announcements',
                    lazy: async () => ({
                      Component: (await import('@/features/announcements/pages/AnnouncementsPage'))
                        .AnnouncementsPage,
                    }),
                  },
                  {
                    path: '/admin/banners',
                    lazy: async () => ({
                      Component: (await import('@/features/banners/pages/BannersPage')).BannersPage,
                    }),
                  },
                  {
                    path: '/admin/about',
                    lazy: async () => ({
                      Component: (await import('@/features/about/pages/AboutAdminPage')).AboutAdminPage,
                    }),
                  },
                  {
                    path: '/admin/reviews',
                    lazy: async () => ({
                      Component: (await import('@/features/reviews/pages/ReviewsPage')).ReviewsPage,
                    }),
                  },
                  {
                    path: '/admin/notifications',
                    lazy: async () => ({
                      Component: (await import('@/features/inbox/pages/NotificationsPage')).NotificationsPage,
                    }),
                  },
                  {
                    path: '/admin/notification-log',
                    lazy: async () => ({
                      Component: (await import('@/features/inbox/pages/NotificationLogPage'))
                        .NotificationLogPage,
                    }),
                  },
                  {
                    path: '/admin/settings',
                    lazy: async () => ({
                      Component: (await import('@/features/settings/pages/SettingsPage')).SettingsPage,
                    }),
                  },
                  {
                    path: '/admin/roles',
                    lazy: async () => ({
                      Component: (await import('@/features/users/pages/RolesPage')).RolesPage,
                    }),
                  },
                  ...comingSoonRoutes(adminNav),
                ],
              },
            ],
          },
        ],
      },
    ],
  },
]);

// Before the new page renders: the website and the admin panel each have their own session.
router.subscribe(({ location }) => enterPath(location.pathname));
