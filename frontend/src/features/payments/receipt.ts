import { downloadFile } from '@/lib/download';
import type { Payment } from '@/types/api';

/** Only paid payments have a receipt. */
export const hasReceipt = (p: Pick<Payment, 'status'>) => p.status === 'paid' || p.status === 'refund_due';

/** Downloads a payment's PDF receipt (patients: their own; admins: any). */
export const downloadReceipt = (p: Pick<Payment, 'id' | 'receiptNo'>) =>
  downloadFile(`/payments/${p.id}/receipt.pdf`, `invoice-${p.receiptNo.replaceAll('/', '-')}.pdf`);
