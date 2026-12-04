import { defineQueue } from '../../infra/queue.js';

export type EmailJob = { to: string; template: 'welcome'; variables: { name: string } };

export const emailQueue = defineQueue<EmailJob>('email');
