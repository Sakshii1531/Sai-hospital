import { Badge, Tooltip } from '@/components/ui';

import { appointmentStatus, type StatusSource } from '../status';

/** The status in words. Staff also get what it means on hover, focus or tap. */
export function AppointmentStatusBadge({
  appointment,
  forPatient = false,
}: {
  appointment: StatusSource;
  /** Worded for the patient reading about their own visit. */
  forPatient?: boolean;
}) {
  const { label, tone, icon, hint } = appointmentStatus(appointment, forPatient);
  const badge = (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
  if (forPatient) return badge;
  return (
    <Tooltip content={hint}>
      <span
        tabIndex={0}
        className="inline-flex rounded outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        {badge}
      </span>
    </Tooltip>
  );
}
