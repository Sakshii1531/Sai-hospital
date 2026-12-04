import type { NextFunction, Request, Response } from 'express';

import type { AuthUser } from '../auth/jwt.js';
import { verifyAccessToken } from '../auth/jwt.js';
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

/** Typed access to the principal inside handlers mounted behind `authenticate`. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
}
