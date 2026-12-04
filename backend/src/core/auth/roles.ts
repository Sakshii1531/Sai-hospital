export const ROLES = ['admin', 'doctor', 'staff', 'patient'] as const;

export type Role = (typeof ROLES)[number];

export const DEFAULT_ROLE: Role = 'patient';
