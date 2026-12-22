import { Mic, MicOff, PhoneOff, UserRound, Video, VideoOff, WifiOff } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { Alert, Button, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';

import type { MediaResult } from '../devices';
import type { Role, RoomPhase } from '../room-protocol';
import { useVideoRoom } from '../use-video-room';

const PHASE_TEXT: Record<RoomPhase, (peer: string) => string> = {
  'waiting-for-doctor': () =>
    'You are in the waiting room. The doctor will join shortly — please stay on this screen.',
  'waiting-for-patient': () => 'Waiting for the patient to join…',
  connecting: () => 'Connecting the call…',
  connected: () => '',
  'peer-disconnected': (peer) => `${peer} got disconnected. Waiting for them to reconnect…`,
  'doctor-unavailable': () =>
    'The doctor is unable to take this consultation. You can pick a new time free of charge, or cancel for a full refund.',
  ended: () => 'The consultation has ended.',
};

function StreamVideo({
  stream,
  muted,
  mirrored,
  className,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn('size-full object-cover', mirrored && '-scale-x-100', className)}
    />
  );
}

/**
 * The call itself, for either side: the other person large, yourself small, and the controls.
 * Shows the waiting room until both are in, and what happens when someone drops.
 */
export function VideoRoom({
  consultationId,
  role,
  media,
  peerName,
  onLeft,
  onEnded,
  extraControls,
}: {
  consultationId: string;
  role: Role;
  media: MediaResult;
  peerName: string;
  onLeft: () => void;
  onEnded?: () => void;
  extraControls?: ReactNode;
}) {
  const room = useVideoRoom({
    consultationId,
    role,
    localStream: media.stream,
    device: { camera: media.camera, microphone: media.microphone },
  });

  useEffect(() => {
    if (room.phase === 'ended') onEnded?.();
  }, [room.phase, onEnded]);

  if (room.error)
    return (
      <Alert tone="error" title="Could not join the consultation">
        {room.error}
      </Alert>
    );

  const message = PHASE_TEXT[room.phase](peerName);
  const connected = room.phase === 'connected';
  return (
    <div className="space-y-3">
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-slate-900 text-white">
        {room.remoteStream && connected ? (
          <StreamVideo stream={room.remoteStream} />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center">
            {room.phase === 'connecting' || room.phase.startsWith('waiting') ? (
              <Spinner className="size-7 text-white/80" />
            ) : (
              <UserRound className="size-10 text-white/60" aria-hidden="true" />
            )}
            <p className="max-w-md text-sm text-white/90" role="status">
              {message}
            </p>
          </div>
        )}
        {connected && (
          <span className="absolute top-3 left-3 rounded-md bg-black/50 px-2 py-1 text-xs">{peerName}</span>
        )}
        {room.reconnecting && (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-md bg-amber-500/90 px-2 py-1 text-xs font-medium text-slate-900">
            <WifiOff className="size-3.5" aria-hidden="true" />
            Reconnecting…
          </span>
        )}
        <div className="absolute right-3 bottom-3 aspect-video w-28 overflow-hidden rounded-lg bg-slate-800 ring-2 ring-white/20 sm:w-40">
          {media.camera && room.cameraOn ? (
            <StreamVideo stream={media.stream} muted mirrored />
          ) : (
            <div className="flex size-full items-center justify-center text-white/60">
              <VideoOff className="size-5" aria-hidden="true" />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          variant="secondary"
          onClick={room.toggleMic}
          disabled={!media.microphone}
          aria-pressed={!room.micOn}
          aria-label={room.micOn ? 'Mute microphone' : 'Unmute microphone'}
        >
          {room.micOn ? (
            <Mic className="size-4" aria-hidden="true" />
          ) : (
            <MicOff className="size-4 text-red-600" aria-hidden="true" />
          )}
          {room.micOn ? 'Mute' : 'Unmute'}
        </Button>
        <Button
          variant="secondary"
          onClick={room.toggleCamera}
          disabled={!media.camera}
          aria-pressed={!room.cameraOn}
          aria-label={room.cameraOn ? 'Turn camera off' : 'Turn camera on'}
        >
          {room.cameraOn ? (
            <Video className="size-4" aria-hidden="true" />
          ) : (
            <VideoOff className="size-4 text-red-600" aria-hidden="true" />
          )}
          {room.cameraOn ? 'Camera off' : 'Camera on'}
        </Button>
        {extraControls}
        <Button
          variant="danger"
          onClick={async () => {
            await room.leave();
            onLeft();
          }}
        >
          <PhoneOff className="size-4" aria-hidden="true" />
          Leave
        </Button>
      </div>
      {role === 'patient' && room.phase !== 'ended' && (
        <p className="text-center text-xs text-slate-500">
          If the call drops, you can rejoin from the consultation page until the doctor completes it.
        </p>
      )}
    </div>
  );
}
