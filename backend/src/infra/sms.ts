import { env } from '../config/env.js';
import { AppError } from '../core/errors.js';
import { logger } from '../core/logger.js';
import { e164Mobile } from '../core/mobile.js';

/**
 * Whether sign-in codes are only logged and handed back to the app instead of texted: the
 * development stand-in until an SMS gateway is set up. Never on production.
 */
export const isSmsDevMode = () => env.SMS_PROVIDER === 'log' && env.APP_ENV !== 'production';

/**
 * Texts a one-time sign-in code to a mobile (as stored: core/mobile.ts). With SMS_PROVIDER=log nothing
 * is sent: outside production the code is logged; on production this fails, as patients would
 * otherwise wait for a text that never comes.
 */
export async function sendOtpSms(mobile: string, code: string, hospital: string) {
  if (env.SMS_PROVIDER === 'log') {
    if (!isSmsDevMode()) {
      logger.error('SMS_PROVIDER is "log" on production: no SMS gateway is set up for sign-in codes');
      throw new AppError(503, 'INTERNAL_ERROR', "We can't send sign-in codes right now. Please call the hospital.");
    }
    logger.info({ mobile: e164Mobile(mobile) }, `[dev SMS] ${code} is your ${hospital} sign-in code`);
  }
}
