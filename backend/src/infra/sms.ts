import { env } from '../config/env.js';
import { AppError } from '../core/errors.js';
import { logger } from '../core/logger.js';
import { e164Mobile } from '../core/mobile.js';

/**
 * Whether sign-in codes are handed back to the app (shown on the sign-in screen) instead of
 * texted: development and automated tests only. Staging may hold real people's numbers, so it
 * never shows a code to whoever typed the number in.
 */
export const isSmsDevMode = () =>
  env.SMS_PROVIDER === 'log' && (env.APP_ENV === 'development' || env.APP_ENV === 'test');

/**
 * Texts a one-time sign-in code to a mobile (as stored: core/mobile.ts). With SMS_PROVIDER=log nothing
 * is sent: outside production the code is only written to the API log (staging testers read it
 * there, or use OTP_TEST_NUMBERS); on production this fails, as patients would otherwise wait for a
 * text that never comes.
 */
export async function sendOtpSms(mobile: string, code: string, hospital: string) {
  if (env.SMS_PROVIDER === 'log') {
    if (env.APP_ENV === 'production') {
      logger.error('SMS_PROVIDER is "log" on production: no SMS gateway is set up for sign-in codes');
      throw new AppError(
        503,
        'INTERNAL_ERROR',
        "We can't send sign-in codes right now. Please call the hospital.",
      );
    }
    logger.info({ mobile: e164Mobile(mobile) }, `[dev SMS] ${code} is your ${hospital} sign-in code`);
  }
}
