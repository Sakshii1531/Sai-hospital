import { QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';

import { Button, Modal } from '@/components/ui';

/**
 * "Show QR": the booking number as a code, for the reception to scan. It holds the number only, so
 * a photo of it tells nothing about the patient.
 */
export function BookingQrButton({ bookingNo, className }: { bookingNo: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        className={className}
        aria-label={`Show the QR code of ${bookingNo}`}
        onClick={() => setOpen(true)}
      >
        <QrCode className="size-4" aria-hidden="true" />
        Show QR
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Show this at the reception">
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <span className="rounded-2xl border border-slate-200 bg-white p-4">
            <QRCodeSVG value={bookingNo} size={208} level="M" title={`QR code of booking ${bookingNo}`} />
          </span>
          <div>
            <p className="tabular font-mono text-lg font-semibold text-slate-900">{bookingNo}</p>
            <p className="mt-1 max-w-xs text-sm text-slate-600">
              The reception scans it to check you in. You can also tell them this booking ID or your phone
              number.
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
