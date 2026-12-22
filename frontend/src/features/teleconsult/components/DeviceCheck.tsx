import { Camera, CameraOff, Check, Mic, MicOff, RotateCcw, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert, Button, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';

import { DEVICE_PROBLEM_TEXT, openMedia, stopMedia, type MediaResult } from '../devices';

/** A live microphone level (0–1) from an audio track, for "say something" feedback. */
function useMicLevel(stream: MediaStream | null) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!stream?.getAudioTracks().length || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((sum, v) => sum + v, 0) / data.length;
      setLevel(Math.min(1, avg / 80));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      void ctx.close();
    };
  }, [stream]);
  return level;
}

/**
 * Before entering the consultation: asks for camera and microphone, shows a preview and a mic
 * level, and explains what to do when something is blocked or missing. A working microphone is
 * needed; without a camera the patient can still consult by voice.
 */
export function DeviceCheck({
  onReady,
  joinLabel = 'Join video consultation',
  busy = false,
}: {
  onReady: (media: MediaResult) => void;
  joinLabel?: string;
  busy?: boolean;
}) {
  const [media, setMedia] = useState<MediaResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const handedOver = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const level = useMicLevel(media?.stream ?? null);

  useEffect(() => {
    let cancelled = false;
    let opened: MediaResult | null = null;
    void openMedia().then((result) => {
      if (cancelled) return stopMedia(result.stream);
      opened = result;
      setMedia(result);
    });
    return () => {
      cancelled = true;
      // Stop the preview unless the stream was handed over to the call.
      if (!handedOver.current) stopMedia(opened?.stream);
    };
  }, [attempt]);

  useEffect(() => {
    if (video.current && media?.stream) video.current.srcObject = media.stream;
  }, [media]);

  if (!media)
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-sm text-slate-600">
        <Spinner className="size-6 text-brand-600" />
        Asking for your camera and microphone… Allow access when your browser asks.
      </div>
    );

  const canJoin = media.microphone;
  return (
    <div className="space-y-4">
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-slate-900">
        {media.camera ? (
          <video ref={video} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 text-slate-300">
            <CameraOff className="size-10" aria-hidden="true" />
            <span className="text-sm">Camera off</span>
          </div>
        )}
      </div>

      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        <DeviceRow
          ok={media.camera}
          icon={media.camera ? Camera : CameraOff}
          label="Camera"
          okText="Working"
          failText="Not available"
        />
        <li className="flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
          {media.microphone ? (
            <Mic className="size-4 text-emerald-600" aria-hidden="true" />
          ) : (
            <MicOff className="size-4 text-red-600" aria-hidden="true" />
          )}
          <span className="font-medium text-slate-900">Microphone</span>
          {media.microphone ? (
            <span
              className="ml-auto flex h-2 w-24 overflow-hidden rounded-full bg-slate-100"
              aria-label="Microphone level"
            >
              <span
                className="bg-emerald-500 transition-[width]"
                style={{ width: `${Math.round(level * 100)}%` }}
              />
            </span>
          ) : (
            <span className="ml-auto text-red-700">Not available</span>
          )}
        </li>
      </ul>
      {media.microphone && (
        <p className="text-xs text-slate-500">Say something: the green bar should move.</p>
      )}

      {media.problem && (
        <Alert tone={canJoin ? 'info' : 'error'}>
          {DEVICE_PROBLEM_TEXT[media.problem]}
          {canJoin && !media.camera && ' You can still join with audio only.'}
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          size="lg"
          disabled={!canJoin}
          isLoading={busy}
          onClick={() => {
            handedOver.current = true;
            onReady(media);
          }}
        >
          {canJoin && <Video className="size-4" aria-hidden="true" />}
          {media.camera ? joinLabel : canJoin ? 'Join with audio only' : joinLabel}
        </Button>
        {(!media.camera || !media.microphone) && (
          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              stopMedia(media.stream);
              setMedia(null);
              setAttempt((n) => n + 1);
            }}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Check again
          </Button>
        )}
      </div>
    </div>
  );
}

function DeviceRow({
  ok,
  icon: Icon,
  label,
  okText,
  failText,
}: {
  ok: boolean;
  icon: typeof Camera;
  label: string;
  okText: string;
  failText: string;
}) {
  return (
    <li className="flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <Icon className={cn('size-4', ok ? 'text-emerald-600' : 'text-red-600')} aria-hidden="true" />
      <span className="font-medium text-slate-900">{label}</span>
      <span
        className={cn('ml-auto inline-flex items-center gap-1', ok ? 'text-emerald-700' : 'text-red-700')}
      >
        {ok && <Check className="size-3.5" aria-hidden="true" />}
        {ok ? okText : failText}
      </span>
    </li>
  );
}
