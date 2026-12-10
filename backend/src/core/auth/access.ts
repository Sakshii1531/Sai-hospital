import type { Request } from 'express';

/** Signed in to the admin panel (any staff account, whatever its role's permissions). */
export const isAdminRequest = (req: Request) => !!req.user && req.user.role !== 'patient';

/** Non-admins only ever see active records, whatever they ask for. */
export const visibleActiveFilter = (req: Request, requested: boolean | undefined) =>
  isAdminRequest(req) ? requested : true;
