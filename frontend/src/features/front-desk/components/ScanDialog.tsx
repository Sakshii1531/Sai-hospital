import { useEffect, useRef, useState } from 'react';

import { Alert, Modal, Spinner } from '@/components/ui';

/** Reads the QR code of a booking with the device's camera. Its content is the booking ID. */
export function ScanDialog({
  open,
  onClose,
  onScan,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (text: string) => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Scan the patient's QR code">
      {open && <Scanner onScan={onScan} />}
    </Modal>
  );
}

const CAMERA_PROBLEM: Record<string, string> = {
  NotAllowedError: 'The camera is blocked. Allow it for this site in the browser, then open this again.',
  NotFoundError: 'No camera was found on this device. Type the booking ID in the search box instead.',
  NotReadableError: 'The camera is being used by another app. Close that and try again.',
};
const NO_CAMERA = 'The camera can’t be used here. Type the booking ID in the search box instead.';

function Scanner({ onScan }: { onScan: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onScan);
  const [problem, setProblem] = useState<string>();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    found.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let stopped = false;
    let camera: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      camera?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      // Loaded only here: nobody else needs the reader.
      const { default: jsQR } = await import('jsqr');
      camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const view = video.current;
      if (stopped || !view) return stop();
      view.srcObject = camera;
      await view.play();
      setReady(true);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const look = () => {
        if (stopped) return;
        if (view.videoWidth > 0) {
          // 640 px is plenty for a code held up to the camera, and quick to read.
          const scale = Math.min(1, 640 / view.videoWidth);
          canvas.width = Math.round(view.videoWidth * scale);
          canvas.height = Math.round(view.videoHeight * scale);
          context.drawImage(view, 0, 0, canvas.width, canvas.height);
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
          const text = jsQR(data, canvas.width, canvas.height)?.data.trim();
          if (text) return found.current(text.slice(0, 100));
        }
        timer = setTimeout(look, 200);
      };
      look();
    };
    start().catch((error: unknown) => {
      if (stopped) return;
      stop();
      setProblem(CAMERA_PROBLEM[error instanceof Error ? error.name : ''] ?? NO_CAMERA);
    });
    return stop;
  }, []);

  if (problem) return <Alert tone="error">{problem}</Alert>;
  return (
    <div className="space-y-3">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-slate-900 sm:aspect-video">
        <video ref={video} muted playsInline className="size-full object-cover" />
        {ready ? (
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 size-44 -translate-1/2 rounded-2xl border-4 border-white/80"
          />
        ) : (
          <Spinner className="absolute inset-0 m-auto size-6 text-white" />
        )}
      </div>
      <p className="text-center text-sm text-slate-600">
        Hold the code from the patient&apos;s booking inside the frame. The booking opens by itself.
      </p>
    </div>
  );
}
