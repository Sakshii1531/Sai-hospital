import type { Request } from 'express';

export const isAdminRequest = (req: Request) => req.user?.role === 'admin';

/** Non-admins only ever see active records, whatever they ask for. */
export const visibleActiveFilter = (req: Request, requested: boolean | undefined) =>
  isAdminRequest(req) ? requested : true;
