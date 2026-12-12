import { Badge } from '@/components/ui';
import type { Consultation } from '@/types/api';

import { consultationDisplay } from '../status';

export function ConsultationStatusBadge({
  consultation,
}: {
  consultation: Pick<Consultation, 'status' | 'paymentState' | 'patient'>;
}) {
  const { label, tone, icon } = consultationDisplay(consultation);
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
