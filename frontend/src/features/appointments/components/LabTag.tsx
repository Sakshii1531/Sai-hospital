import { FlaskConical } from 'lucide-react';

import { Badge, type BadgeTone } from '@/components/ui';
import { useLabsOfMyPatients } from '@/features/lab-orders';
import { hospitalToday } from '@/lib/hospital-date';
import type { Appointment, DoctorLab } from '@/types/api';

const STATE: Record<DoctorLab['state'], { label: string; tone: BadgeTone }> = {
  not_yet: { label: 'sample not given yet', tone: 'neutral' },
  at_lab: { label: 'waiting at the lab', tone: 'warning' },
  collected: { label: 'sample collected', tone: 'info' },
  report_ready: { label: 'report ready', tone: 'success' },
};

/** For the doctor: how far the lab tests booked with a visit are, e.g. when the patient is not outside. */
export function LabTag({ appointment: a, className }: { appointment: Appointment; className?: string }) {
  if (!a.combinedBookingId) return null;
  return <Tag appointment={a} className={className} />;
}

function Tag({ appointment: a, className }: { appointment: Appointment; className?: string }) {
  const labs = useLabsOfMyPatients(a.date === hospitalToday() ? undefined : a.date, a.doctor.id);
  const lab = labs.data?.find((l) => l.appointmentId === a.id);
  if (!lab) return null;
  const { label, tone } = STATE[lab.state];
  return (
    <Badge tone={tone} icon={FlaskConical} className={className}>
      {lab.tests} lab test{lab.tests === 1 ? '' : 's'}: {label}
    </Badge>
  );
}
