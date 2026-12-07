import { Router } from 'express';

import { accountRouter } from '../modules/account/index.js';
import { appointmentRouter } from '../modules/appointments/index.js';
import { authRouter } from '../modules/auth/index.js';
import { bannerRouter } from '../modules/banners/index.js';
import { branchRouter } from '../modules/branches/index.js';
import { dashboardRouter } from '../modules/dashboard/index.js';
import { departmentRouter } from '../modules/departments/index.js';
import { diagnosticsRouter } from '../modules/diagnostics/index.js';
import { doctorRouter } from '../modules/doctors/index.js';
import { familyRouter } from '../modules/family/index.js';
import { faqRouter } from '../modules/faqs/index.js';
import { filesRouter } from '../modules/files/files.routes.js';
import { mediaRouter } from '../modules/files/media.routes.js';
import { labOrderRouter } from '../modules/lab-orders/index.js';
import { membershipsRouter } from '../modules/memberships/index.js';
import { newsletterRouter } from '../modules/newsletter/index.js';
import { paymentRouter } from '../modules/payments/index.js';
import { reviewRouter } from '../modules/reviews/index.js';
import { settingsRouter } from '../modules/settings/index.js';
import { supportRouter } from '../modules/support/index.js';
import { userRouter } from '../modules/users/index.js';

/** Version 1 of the public API. Breaking changes go into a new `v2.ts` router. */
export const v1Router = Router();

v1Router.use('/auth', authRouter);
v1Router.use('/users', userRouter);
v1Router.use('/account', accountRouter);
v1Router.use('/branches', branchRouter);
v1Router.use('/departments', departmentRouter);
v1Router.use('/doctors', doctorRouter);
v1Router.use('/diagnostics/orders', labOrderRouter);
v1Router.use('/diagnostics', diagnosticsRouter);
v1Router.use('/memberships', membershipsRouter);
v1Router.use('/appointments', appointmentRouter);
v1Router.use('/payments', paymentRouter);
v1Router.use('/dashboard', dashboardRouter);
v1Router.use('/files', filesRouter);
v1Router.use('/media', mediaRouter);
v1Router.use('/settings', settingsRouter);
v1Router.use('/support', supportRouter);
v1Router.use('/faqs', faqRouter);
v1Router.use('/family', familyRouter);
v1Router.use('/banners', bannerRouter);
v1Router.use('/reviews', reviewRouter);
v1Router.use('/newsletter', newsletterRouter);
