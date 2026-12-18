import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

import { API_V1_PREFIX } from '../config/constants.js';
import { registry } from '../core/openapi/registry.js';
import { registerAboutDocs } from '../modules/about/index.js';
import { registerAccountDocs } from '../modules/account/index.js';
import { registerAppointmentDocs } from '../modules/appointments/index.js';
import { registerAuthDocs } from '../modules/auth/index.js';
import { registerAnnouncementDocs } from '../modules/announcements/index.js';
import { registerBannerDocs } from '../modules/banners/index.js';
import { registerBlogDocs } from '../modules/blogs/index.js';
import { registerBranchDocs } from '../modules/branches/index.js';
import { registerDashboardDocs } from '../modules/dashboard/index.js';
import { registerDepartmentDocs } from '../modules/departments/index.js';
import { registerDiagnosticsDocs } from '../modules/diagnostics/index.js';
import { registerDoctorDocs } from '../modules/doctors/index.js';
import { registerFamilyDocs } from '../modules/family/index.js';
import { registerFaqDocs } from '../modules/faqs/index.js';
import { registerSeoDocs } from '../modules/seo/index.js';
import { registerBookingDocs } from '../modules/bookings/index.js';
import { registerFrontDeskDocs } from '../modules/front-desk/index.js';
import { registerHomeCollectionDocs } from '../modules/home-collection/index.js';
import { registerHomeVisitDocs } from '../modules/home-visits/index.js';
import { registerLeadDocs } from '../modules/leads/index.js';
import { registerLiveDocs } from './live.js';
import { registerInboxDocs } from '../modules/inbox/index.js';
import { registerLabOrderDocs } from '../modules/lab-orders/index.js';
import { registerMembershipsDocs } from '../modules/memberships/index.js';
import { registerNewsletterDocs } from '../modules/newsletter/index.js';
import { registerPaymentDocs } from '../modules/payments/index.js';
import { registerReportsDocs } from '../modules/reports/index.js';
import { registerReviewDocs } from '../modules/reviews/index.js';
import { registerRoleDocs } from '../modules/roles/index.js';
import { registerSettingsDocs } from '../modules/settings/index.js';
import { registerStaffDocs } from '../modules/staff/index.js';
import { registerSupportDocs } from '../modules/support/index.js';
import { registerTeleconsultDocs } from '../modules/teleconsult/index.js';
import { registerUserDocs } from '../modules/users/index.js';
import { registerVisitDocs } from '../modules/visits/index.js';

let document: ReturnType<OpenApiGeneratorV31['generateDocument']> | undefined;

export function getOpenApiDocument() {
  if (!document) {
    registerAuthDocs();
    registerUserDocs();
    registerRoleDocs();
    registerStaffDocs();
    registerBranchDocs();
    registerDepartmentDocs();
    registerDoctorDocs();
    registerDiagnosticsDocs();
    registerMembershipsDocs();
    registerAppointmentDocs();
    registerBookingDocs();
    registerLeadDocs();
    registerFrontDeskDocs();
    registerTeleconsultDocs();
    registerHomeVisitDocs();
    registerLiveDocs();
    registerVisitDocs();
    registerLabOrderDocs();
    registerPaymentDocs();
    registerDashboardDocs();
    registerSettingsDocs();
    registerAboutDocs();
    registerSupportDocs();
    registerFaqDocs();
    registerFamilyDocs();
    registerAccountDocs();
    registerReportsDocs();
    registerBannerDocs();
    registerAnnouncementDocs();
    registerBlogDocs();
    registerSeoDocs();
    registerReviewDocs();
    registerNewsletterDocs();
    registerHomeCollectionDocs();
    registerInboxDocs();

    document = new OpenApiGeneratorV31(registry.definitions).generateDocument({
      openapi: '3.1.0',
      info: { title: 'Sai Hospital API', version: '1.0.0' },
      servers: [{ url: API_V1_PREFIX }],
    });
  }
  return document;
}

export function createDocsRouter() {
  const router = Router();
  const spec = getOpenApiDocument();

  router.get('/openapi.json', (_req, res) => res.json(spec));
  router.use('/', swaggerUi.serve, swaggerUi.setup(spec));

  return router;
}
