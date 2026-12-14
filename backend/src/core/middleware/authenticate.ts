import type { NextFunction, Request, Response } from 'express';

import type { AuthUser } from '../auth/jwt.js';
import { verifyAccessToken } from '../auth/jwt.js';
import type { Permission } from '../auth/permissions.js';
import type { Role } from '../auth/roles.js';
import { AppError } from '../errors.js';

/** Requires a valid `Authorization: Bearer <access token>` header. */
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  const user = token ? verifyAccessToken(token) : null;

  if (!user) throw AppError.unauthorized('Invalid or expired access token');

  req.user = user;
  next();
}

/**
 * For routes visitors may use without signing in (the public website's catalogue): signs the
 * request in when it carries a token, otherwise lets it through anonymously. A token that is
 * present but invalid is still rejected, so the client knows to refresh it.
 * Every route behind this that changes data or shows personal data needs `authorize(...)`.
 */
export function optionalAuthenticate(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) return next();
  authenticate(req, res, next);
}

/** Allows the request only for the given roles. Use after `authenticate`. */
export function authorize(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (!roles.includes(req.user.role)) throw AppError.forbidden();
    next();
  };
}

/** Whether the principal is an admin-panel account (any non-patient). */
export const isPanelUser = (user: AuthUser) => user.role !== 'patient';

/** Whether the principal is a panel account holding every one of the permissions. */
export const hasPermissions = (user: AuthUser, permissions: Permission[]) =>
  isPanelUser(user) && permissions.every((p) => user.permissions.includes(p));

/**
 * Admin-panel routes: allows only panel accounts whose role grants every listed permission.
 * Use after `authenticate` (or `optionalAuthenticate`, which then requires a signed-in user).
 */
export function requirePermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (!hasPermissions(req.user, permissions)) {
      throw AppError.forbidden("Your role doesn't have permission to do this");
    }
    next();
  };
}

/** Admin-panel routes several sections need: allows panel accounts holding any one of the permissions. */
export function requireAnyPermission(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (!permissions.some((p) => hasPermissions(req.user!, [p]))) {
      throw AppError.forbidden("Your role doesn't have permission to do this");
    }
    next();
  };
}

/**
 * Routes shared by both panels: patients pass (the service limits them to their own records),
 * panel accounts need the permissions.
 */
export function patientOr(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (req.user.role === 'patient' || hasPermissions(req.user, permissions)) return next();
    throw AppError.forbidden("Your role doesn't have permission to do this");
  };
}

/** The same for staff holding any one of the permissions: the service narrows down what each may see. */
export function patientOrAny(...permissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (req.user.role === 'patient' || permissions.some((p) => hasPermissions(req.user!, [p]))) return next();
    throw AppError.forbidden("Your role doesn't have permission to do this");
  };
}

/** Typed access to the principal inside handlers mounted behind `authenticate`. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
}
