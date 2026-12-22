/**
 * Account kinds: patients (patient app) and admin-panel accounts. Every staff member (doctor, front
 * desk, lab...) is an `admin` account; what each may do comes from its RBAC role (see /roles).
 */
export const ROLES = ['admin', 'patient'] as const;

export type Role = (typeof ROLES)[number];

export const DEFAULT_ROLE: Role = 'patient';
