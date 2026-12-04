import { Zap } from 'lucide-react';

import { Badge } from '@/components/ui';

/** Booked by a member whose plan includes priority appointments. */
export function PriorityBadge({ priority }: { priority: boolean }) {
  return priority ? (
    <Badge tone="warning" icon={Zap} className="ml-1.5 align-middle">
      Priority
    </Badge>
  ) : null;
}
