import nodemailer, { type Transporter } from 'nodemailer';

import { env, isProduction } from '../config/env.js';
import { logger } from '../core/logger.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transporter: Transporter | undefined;

const getTransporter = () => {
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }),
  });
  return transporter;
};

export const isMailConfigured = () => Boolean(env.SMTP_HOST);

/**
 * Sends one email over SMTP. Without SMTP_HOST nothing is sent: outside production the message
 * (with any link in it) is written to the log so the flow can be tested locally; in production
 * only a warning is logged, never the content.
 */
export async function sendMail(message: MailMessage) {
  if (!isMailConfigured()) {
    if (isProduction) {
      logger.warn({ subject: message.subject }, 'SMTP_HOST not set: email not sent');
    } else {
      logger.info(
        { to: message.to, subject: message.subject, text: message.text },
        'Email (not sent: no SMTP_HOST)',
      );
    }
    return;
  }
  await getTransporter().sendMail({ from: env.MAIL_FROM, ...message });
}
