import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import type { Payment } from '@/types/api';

import { downloadReceipt, hasReceipt } from '../receipt';

interface ReceiptButtonProps extends Omit<ComponentProps<typeof Button>, 'onClick' | 'children'> {
  payment: Pick<Payment, 'id' | 'receiptNo' | 'status'>;
  /** Shorter text, for tight rows. */
  label?: string;
}

/** "Download invoice" (PDF) for a paid payment; renders nothing for unpaid ones. */
export function ReceiptButton({
  payment,
  label = 'Download invoice',
  className,
  ...rest
}: ReceiptButtonProps) {
  const download = useMutation({ mutationFn: () => downloadReceipt(payment) });
  if (!hasReceipt(payment)) return null;
  return (
    <span className={cn('inline-flex flex-col items-end gap-1', className)}>
      <Button
        variant="secondary"
        size="sm"
        {...rest}
        isLoading={download.isPending}
        onClick={() => download.mutate()}
        aria-label={`${label} ${payment.receiptNo}`}
      >
        {!download.isPending && <Download className="size-4" aria-hidden="true" />}
        {label}
      </Button>
      {download.isError && (
        <span role="alert" className="text-xs text-red-700">
          {getErrorMessage(download.error)}
        </span>
      )}
    </span>
  );
}
