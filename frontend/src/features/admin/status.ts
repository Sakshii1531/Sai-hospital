import type { BadgeTone } from '@/components/ui';

import type { DoctorState, QueueStatus } from './types';

export const queueStatus: Record<QueueStatus, { label: string; tone: BadgeTone }> = {
  waiting: { label: 'Waiting', tone: 'warning' },
  in_consult: { label: 'In consult', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

export const doctorState: Record<DoctorState, { label: string; className: string }> = {
  available: { label: 'Available', className: 'text-green-700' },
  in_consult: { label: 'In consult', className: 'text-sky-700' },
  in_surgery: { label: 'In surgery', className: 'text-orange-700' },
  off_duty: { label: 'Off duty', className: 'text-slate-500' },
};
