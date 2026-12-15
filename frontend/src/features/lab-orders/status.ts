import {
  CalendarX2,
  CircleX,
  ClipboardList,
  Clock,
  FileCheck2,
  Loader,
  TestTube,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { LabOrderStatus } from '@/types/api';

export const LAB_ORDER_STATUS: Record<LabOrderStatus, { label: string; tone: BadgeTone; icon: LucideIcon }> =
  {
    // Booked in the app, held until paid online; confirmed (ordered) by the payment.
    pending_payment: { label: 'Awaiting payment', tone: 'warning', icon: Clock },
    ordered: { label: 'Ordered', tone: 'info', icon: ClipboardList },
    sample_collected: { label: 'Sample collected', tone: 'warning', icon: TestTube },
    processing: { label: 'Processing', tone: 'warning', icon: Loader },
    report_ready: { label: 'Report ready', tone: 'success', icon: FileCheck2 },
    cancelled: { label: 'Cancelled', tone: 'danger', icon: CircleX },
    // Never came for the sample, not even within the validity days.
    expired: { label: 'Expired', tone: 'neutral', icon: CalendarX2 },
  };

export const LAB_ORDER_STATUS_OPTIONS = Object.entries(LAB_ORDER_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

type NextStatus = Exclude<LabOrderStatus, 'ordered' | 'pending_payment' | 'expired'>;

/** Lab staff actions per status (mirrors the API's transitions). Uploading a report also marks it ready. */
export const NEXT_LAB_ACTIONS: Record<LabOrderStatus, Array<{ status: NextStatus; label: string }>> = {
  pending_payment: [], // nothing to do until it is paid (or let go)
  ordered: [
    { status: 'sample_collected', label: 'Sample collected' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  sample_collected: [
    { status: 'processing', label: 'Processing' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  processing: [{ status: 'cancelled', label: 'Cancel' }],
  report_ready: [],
  cancelled: [],
  expired: [],
};
