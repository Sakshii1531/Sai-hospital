import { logger } from '../../core/logger.js';
import { emailQueue } from './email.queue.js';

export const notificationService = {
  /** Fire-and-forget: a queue outage must never fail the user's request. */
  sendWelcomeEmail(user: { email: string; name: string }) {
    emailQueue
      .add('welcome', { to: user.email, template: 'welcome', variables: { name: user.name } })
      .catch((err: unknown) => logger.error({ err }, 'Failed to enqueue welcome email'));
  },
};
