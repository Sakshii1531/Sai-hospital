import { Badge } from '@/components/ui';
import type { AppointmentStatus } from '@/types/api';

import { APPOINTMENT_STATUS } from '../status';

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const { label, tone, icon } = APPOINTMENT_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
