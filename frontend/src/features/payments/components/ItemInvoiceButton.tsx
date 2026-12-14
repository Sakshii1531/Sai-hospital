import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { downloadFile } from '@/lib/download';
import type { PaymentPurpose } from '@/types/api';

/** Downloads the PDF invoice of a paid visit or order, for pages that don't have its payment at hand. */
export function ItemInvoiceButton({
  purpose,
  referenceId,
  wrapperClassName,
  ...rest
}: { purpose: PaymentPurpose; referenceId: string; wrapperClassName?: string } & Omit<
  ComponentProps<typeof Button>,
  'onClick' | 'children'
>) {
  const download = useMutation({
    mutationFn: () => downloadFile('/payments/invoice.pdf', 'invoice.pdf', { purpose, referenceId }),
  });
  return (
    <span className={cn('inline-flex flex-col items-end gap-1', wrapperClassName)}>
      <Button
        variant="secondary"
        size="sm"
        {...rest}
        isLoading={download.isPending}
        onClick={() => download.mutate()}
      >
        {!download.isPending && <Download className="size-4" aria-hidden="true" />}
        Download invoice
      </Button>
      {download.isError && (
        <span role="alert" className="text-right text-xs text-red-700">
          {getErrorMessage(download.error)}
        </span>
      )}
    </span>
  );
}
