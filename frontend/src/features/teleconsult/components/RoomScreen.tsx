import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { stopMedia, type MediaResult } from '../devices';
import type { Role } from '../room-protocol';
import { DeviceCheck } from './DeviceCheck';
import { VideoRoom } from './VideoRoom';

/**
 * Camera / microphone check with a preview, then the call. The devices are released when the
 * person leaves or this screen goes away.
 */
export function RoomScreen({
  consultationId,
  role,
  peerName,
  onLeft,
  onEnded,
  onStarted,
  extraControls,
}: {
  consultationId: string;
  role: Role;
  peerName: string;
  onLeft: () => void;
  onEnded?: () => void;
  /** The person got past the device check into the room. */
  onStarted?: () => void;
  extraControls?: ReactNode;
}) {
  const [media, setMedia] = useState<MediaResult | null>(null);

  useEffect(() => () => stopMedia(media?.stream), [media]);

  const left = useCallback(() => {
    stopMedia(media?.stream);
    setMedia(null);
    onLeft();
  }, [media, onLeft]);

  if (!media)
    return (
      <DeviceCheck
        joinLabel={role === 'doctor' ? 'Start consultation' : 'Join video consultation'}
        onReady={(m) => {
          setMedia(m);
          onStarted?.();
        }}
      />
    );
  return (
    <VideoRoom
      consultationId={consultationId}
      role={role}
      media={media}
      peerName={peerName}
      onLeft={left}
      onEnded={onEnded}
      extraControls={extraControls}
    />
  );
}
