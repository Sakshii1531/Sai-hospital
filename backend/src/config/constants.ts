export const API_V1_PREFIX = '/api/v1';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/**
 * Both branches are in India (IST, UTC+05:30, no daylight saving). Doctor schedules and
 * booking dates are entered in hospital time and converted with this offset.
 */
export const HOSPITAL_UTC_OFFSET_MINUTES = 330;
