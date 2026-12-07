import { apiClient } from '@/lib/api-client';
import type { Payment } from '@/types/api';

/** Only paid payments have a receipt. */
export const hasReceipt = (p: Pick<Payment, 'status'>) => p.status === 'paid' || p.status === 'refund_due';

/** Downloads a payment's PDF receipt (patients: their own; admins: any). */
export async function downloadReceipt(p: Pick<Payment, 'id' | 'receiptNo'>) {
  const { data: blob } = await apiClient.get<Blob>(`/payments/${p.id}/receipt.pdf`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `receipt-${p.receiptNo}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before freeing the file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
