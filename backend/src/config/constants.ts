export const API_V1_PREFIX = '/api/v1';
/**
 * One refresh cookie per panel, so a patient and a staff member can be signed in side by side in
 * the same browser. The app says which panel it is in with the X-Panel header.
 */
export const REFRESH_TOKEN_COOKIES = { patient: 'refresh_token', admin: 'refresh_token_admin' } as const;
export type Panel = keyof typeof REFRESH_TOKEN_COOKIES;
export const PANEL_HEADER = 'x-panel';

/**
 * Both branches are in India (IST, UTC+05:30, no daylight saving). Doctor schedules and
 * booking dates are entered in hospital time and converted with this offset.
 */
export const HOSPITAL_UTC_OFFSET_MINUTES = 330;
