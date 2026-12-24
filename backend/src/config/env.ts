import { existsSync } from 'node:fs';
import { z } from 'zod';

// Local development reads `.env`; deployed environments inject real env vars.
// Variables already present in the environment are never overridden.
if (process.env.NODE_ENV !== 'test' && existsSync('.env')) {
  process.loadEnvFile('.env');
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'staging', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  MONGODB_URI: z.string().min(1),
  // Optional: only background jobs need Redis. Without it the API runs and jobs are skipped.
  REDIS_URL: z.string().min(1).optional(),

  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // Two different secrets: a leaked access-token secret must not let anyone mint refresh tokens.
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, 'Use a duration like 15m, 1h')
    .default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  JWT_ISSUER: z.string().min(1).default('sai-hospital-api'),
  JWT_AUDIENCE: z.string().min(1).default('sai-hospital-app'),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),

  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  // Requests per window: for a visitor's connection, and for each signed-in account. Screens left
  // open (live queue, chat) refresh themselves, so accounts need far more.
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_USER_MAX: z.coerce.number().int().positive().default(3000),

  API_DOCS_ENABLED: z.stringbool().default(true),

  // Razorpay (optional). Without keys, online payment is switched off and only counter payments work.
  // Use test-mode keys (rzp_test_...) outside production.
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
  // Without Razorpay keys, a built-in mock gateway (test success / failure screen) takes online
  // payments instead. On by default outside production; set false to show "pay at the counter".
  // Never turn it on in production: it marks items paid without taking any money.
  MOCK_PAYMENTS: z.stringbool().optional(),

  // Lab report storage: Cloudinary when configured, otherwise the local UPLOAD_DIR folder.
  CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(10),

  // The website's public address, used in links inside emails (e.g. password reset).
  APP_URL: z.url().default('http://localhost:5173'),
  PASSWORD_RESET_TTL_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .default(30),

  // Outgoing email over SMTP (optional). Without SMTP_HOST, emails are not sent: in development
  // their content (with any link) is written to the log instead, so flows can still be tested.
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(1).default('Sai Hospital <no-reply@saihospital.local>'),

  // Notifications on phones and computers (Web Push): free, no provider account. Make a key pair once
  // with `npx web-push generate-vapid-keys` and keep it: new keys switch off every device already on.
  // Without them the app offers no phone notifications.
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  // How the push services can reach the sender: an https:// address or mailto:.
  VAPID_SUBJECT: z
    .string()
    .regex(/^(https:\/\/|mailto:)\S+$/, 'Use an https:// address or mailto:name@example.com')
    .default('mailto:no-reply@saihospital.local'),

  // Patient sign-in codes by SMS. `log`: no text is sent; outside production the code is written to
  // the log and returned to the app, so sign-in can be tested, and on production patients can't sign
  // in. `msg91`: texted through MSG91 (https://msg91.com), which needs the three below.
  SMS_PROVIDER: z.enum(['log', 'msg91']).default('log'),
  MSG91_AUTH_KEY: z.string().min(1).optional(),
  // The approved (DLT) sign-in code template, and the name of its variable that takes the code.
  MSG91_OTP_TEMPLATE_ID: z.string().min(1).optional(),
  MSG91_OTP_VARIABLE: z.string().min(1).default('otp'),
  // Test numbers that sign in with a fixed code and get no SMS, for demos and QA: comma-separated
  // "mobile:code" pairs, e.g. "7389961407:123456". Works in any environment once set, so on
  // production only list numbers the hospital controls.
  OTP_TEST_NUMBERS: z
    .string()
    .default('')
    .refine(
      (v) => v.split(',').every((pair) => !pair.trim() || /^[6-9]\d{9}:\d{6}$/.test(pair.trim())),
      'Use comma-separated "mobile:code" pairs: a 10-digit Indian mobile and a 6-digit code',
    )
    .transform(
      (v) =>
        new Map(
          v
            .split(',')
            .map((pair) => pair.trim())
            .filter(Boolean)
            .map((pair) => pair.split(':') as [string, string]),
        ),
    ),

  // true: every mobile number signs in with MOCK_OTP_CODE and no SMS is sent, for testing. Works in
  // any environment. Never leave it on with real patients: anyone who knows the code can open any
  // patient's account with just their mobile number.
  MOCK_OTP: z.stringbool().default(false),
  MOCK_OTP_CODE: z
    .string()
    .regex(/^\d{6}$/, 'Use a 6-digit code')
    .default('123456'),

  // Video consultations (WebRTC). Browsers connect directly; STUN finds their public address.
  // Patients behind strict mobile / office networks also need a TURN relay (e.g. coturn, or a
  // hosted one such as Twilio / Metered / Cloudflare): comma-separated turn: / turns: URLs.
  WEBRTC_STUN_URLS: z.string().default('stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302'),
  WEBRTC_TURN_URLS: z.string().min(1).optional(),
  WEBRTC_TURN_USERNAME: z.string().min(1).optional(),
  WEBRTC_TURN_CREDENTIAL: z.string().min(1).optional(),
});

const withoutEmpty = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));

const parsed = envSchema
  .refine((e) => e.JWT_ACCESS_SECRET !== e.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
    message: 'JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET',
  })
  // APP_ENV defaults to development, which hands sign-in codes back to the app (infra/sms.ts). A
  // production build that forgot to set it would let anyone sign in as any patient.
  .refine((e) => e.NODE_ENV !== 'production' || e.APP_ENV === 'production' || e.APP_ENV === 'staging', {
    path: ['APP_ENV'],
    message: 'With NODE_ENV=production, set APP_ENV to production or staging',
  })
  // Test switches that open every patient account, or mark bookings paid without taking money.
  .refine((e) => e.APP_ENV !== 'production' || !e.MOCK_OTP, {
    path: ['MOCK_OTP'],
    message: 'MOCK_OTP lets anyone sign in to any patient account: turn it off on production',
  })
  .refine((e) => e.APP_ENV !== 'production' || !e.MOCK_PAYMENTS, {
    path: ['MOCK_PAYMENTS'],
    message: 'MOCK_PAYMENTS marks items paid without taking money: turn it off on production',
  })
  .refine((e) => Boolean(e.RAZORPAY_KEY_ID) === Boolean(e.RAZORPAY_KEY_SECRET), {
    path: ['RAZORPAY_KEY_SECRET'],
    message: 'Set both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or neither',
  })
  // Without the webhook, a patient who pays and closes the browser before it confirms waits for
  // the reconciliation job instead of being booked at once.
  .refine((e) => e.APP_ENV !== 'production' || !e.RAZORPAY_KEY_ID || Boolean(e.RAZORPAY_WEBHOOK_SECRET), {
    path: ['RAZORPAY_WEBHOOK_SECRET'],
    message: 'With Razorpay keys on production, set RAZORPAY_WEBHOOK_SECRET and register the webhook',
  })
  .refine((e) => e.SMS_PROVIDER !== 'msg91' || Boolean(e.MSG91_AUTH_KEY && e.MSG91_OTP_TEMPLATE_ID), {
    path: ['SMS_PROVIDER'],
    message: 'With SMS_PROVIDER=msg91, set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID',
  })
  // Behind a proxy with this left at 0, every visitor has the proxy's address: they share one rate
  // limit, and a few busy ones lock everybody out. Only whoever deploys knows, so they must say.
  .refine((e) => e.APP_ENV !== 'production' || Boolean(withoutEmpty.TRUST_PROXY), {
    path: ['TRUST_PROXY'],
    message:
      'On production, set TRUST_PROXY to the number of proxies in front of the API (usually 1; 0 if none)',
  })
  .refine((e) => Boolean(e.VAPID_PUBLIC_KEY) === Boolean(e.VAPID_PRIVATE_KEY), {
    path: ['VAPID_PRIVATE_KEY'],
    message: 'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither',
  })
  .refine(
    (e) =>
      [e.CLOUDINARY_CLOUD_NAME, e.CLOUDINARY_API_KEY, e.CLOUDINARY_API_SECRET].filter(Boolean).length % 3 ===
      0,
    { path: ['CLOUDINARY_API_SECRET'], message: 'Set all three CLOUDINARY_* variables, or none' },
  )
  .safeParse(withoutEmpty);

if (!parsed.success) {
  // The logger depends on env, so report config errors directly and stop.
  process.stderr.write(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}\n`);
  process.exit(1);
}

export const env = parsed.data;

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
