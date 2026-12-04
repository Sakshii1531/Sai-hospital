import { Badge } from '@/components/ui';
import type { LabOrderStatus } from '@/types/api';

import { LAB_ORDER_STATUS } from '../status';

export function LabOrderStatusBadge({ status }: { status: LabOrderStatus }) {
  const { label, tone, icon } = LAB_ORDER_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
