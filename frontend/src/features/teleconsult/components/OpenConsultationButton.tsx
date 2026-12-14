import { useMutation } from '@tanstack/react-query';
import { Video } from 'lucide-react';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui';
import { usePermissions } from '@/features/auth';

import { teleconsultApi } from '../api';

/**
 * Staff: from an appointment to its video consultation (join, reschedule, refund, prescription).
 * Nothing for staff who may not see video consultations.
 */
export function OpenConsultationButton({ appointmentId, date }: { appointmentId: string; date: string }) {
  const navigate = useNavigate();
  const { canAny } = usePermissions();
  const open = useMutation({
    mutationFn: () => teleconsultApi.list({ appointmentId, page: 1, limit: 1 }),
    // Not found or refused: that day's list, which says why.
    onSettled: (found) =>
      navigate(
        found?.items[0] ? `/admin/consultations/${found.items[0].id}` : `/admin/consultations?date=${date}`,
      ),
  });
  if (!canAny('teleconsult.view', 'teleconsult.conduct')) return null;
  return (
    <Button size="sm" variant="secondary" isLoading={open.isPending} onClick={() => open.mutate()}>
      {!open.isPending && <Video className="size-4" aria-hidden="true" />}
      Open consultation
    </Button>
  );
}
