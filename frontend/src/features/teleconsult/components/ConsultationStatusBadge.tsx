import { Badge } from '@/components/ui';
import type { ConsultationStatus } from '@/types/api';

import { CONSULTATION_STATUS } from '../status';

export function ConsultationStatusBadge({ status }: { status: ConsultationStatus }) {
  const { label, tone, icon } = CONSULTATION_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
