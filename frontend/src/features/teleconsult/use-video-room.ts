import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getErrorMessage, toApiError } from '@/lib/api-error';
import type { JoinRoom, RoomSignal, RoomState } from '@/types/api';

import { teleconsultApi, teleconsultKeys } from './api';
import {
  decideSignal,
  OFFER_RETRY_MS,
  roomPhase,
  shouldOffer,
  type LinkState,
  type Role,
  type RoomPhase,
} from './room-protocol';

const FINAL = new Set(['completed', 'cancelled', 'missed', 'expired']);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long after unmounting the room tells the server it left (a remount in between cancels it). */
const LEAVE_DELAY_MS = 300;
/** Leaves waiting to be sent, per consultation. */
const pendingLeaves = new Map<string, number>();

export interface VideoRoom {
  phase: RoomPhase;
  status: RoomState['status'] | null;
  peerOnline: boolean;
  remoteStream: MediaStream | null;
  /** Joining failed (not allowed now, network...): the message to show. */
  error: string | null;
  /** The last poll failed: we're retrying (the patient's network dropped). */
  reconnecting: boolean;
  micOn: boolean;
  cameraOn: boolean;
  toggleMic: () => void;
  toggleCamera: () => void;
  /** Leaves the room (the call can be rejoined until the doctor completes it). */
  leave: () => Promise<void>;
}

/**
 * One side of a video consultation: enters the room, keeps presence and signalling going by
 * polling the API, and runs the WebRTC connection (see room-protocol.ts for who does what).
 * Leaves the room when unmounted or when the page is closed.
 */
export function useVideoRoom({
  consultationId,
  role,
  localStream,
  device,
}: {
  consultationId: string;
  role: Role;
  localStream: MediaStream | null;
  device: { camera: boolean; microphone: boolean };
}): VideoRoom {
  const [room, setRoom] = useState<Pick<RoomState, 'status' | 'peerOnline'> | null>(null);
  const [link, setLinkState] = useState<LinkState>('none');
  const [wasConnected, setWasConnected] = useState(false);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [micOn, setMicOn] = useState(device.microphone);
  const [cameraOn, setCameraOn] = useState(device.camera);

  const pc = useRef<RTCPeerConnection | null>(null);
  const linkRef = useRef<LinkState>('none');
  const iceServers = useRef<RTCIceServer[]>([]);
  const pending = useRef<string[]>([]);
  const awaitingAnswer = useRef(false);
  const lastOfferAt = useRef<number | null>(null);
  const lastReadyAt = useRef(0);
  const sendChain = useRef<Promise<unknown>>(Promise.resolve());
  const stopped = useRef(false);

  // The room learns of status changes first (the doctor started, the call ended): the page around
  // it refreshes at once rather than at its next poll, so its banners and buttons follow.
  const queryClient = useQueryClient();
  const status = room?.status;
  useEffect(() => {
    if (status) void queryClient.invalidateQueries({ queryKey: teleconsultKeys.one(consultationId) });
  }, [status, consultationId, queryClient]);

  const setLink = (next: LinkState) => {
    linkRef.current = next;
    setLinkState(next);
  };

  /** Signals go out one after another, so the other side gets them in order. */
  const send = useCallback(
    (type: RoomSignal['type'], payload?: string) => {
      sendChain.current = sendChain.current
        .then(() =>
          teleconsultApi.signal({ id: consultationId, type, ...(payload !== undefined && { payload }) }),
        )
        .catch(() => undefined); // a lost signal is recovered by the next offer / ready
    },
    [consultationId],
  );

  const closeConnection = useCallback(() => {
    pc.current?.close();
    pc.current = null;
    pending.current = [];
    awaitingAnswer.current = false;
    setRemoteStream(null);
    setLink('none');
  }, []);

  const openConnection = useCallback(() => {
    closeConnection();
    const conn = new RTCPeerConnection({ iceServers: iceServers.current });
    localStream?.getTracks().forEach((track) => conn.addTrack(track, localStream));
    conn.ontrack = (e) => setRemoteStream(e.streams[0] ?? new MediaStream([e.track]));
    conn.onicecandidate = (e) => {
      if (e.candidate) send('candidate', JSON.stringify(e.candidate.toJSON()));
    };
    conn.onconnectionstatechange = () => {
      if (pc.current !== conn) return;
      const state = conn.connectionState;
      if (state === 'connected') {
        setLink('connected');
        setWasConnected(true);
      } else if (state === 'failed' || state === 'closed') setLink('failed');
      else setLink('connecting');
    };
    pc.current = conn;
    setLink('connecting');
    return conn;
  }, [closeConnection, localStream, send]);

  const flushCandidates = useCallback(async () => {
    const conn = pc.current;
    if (!conn) return;
    for (const c of pending.current.splice(0))
      await conn.addIceCandidate(JSON.parse(c)).catch(() => undefined);
  }, []);

  const makeOffer = useCallback(async () => {
    const conn = openConnection();
    lastOfferAt.current = Date.now();
    const offer = await conn.createOffer();
    await conn.setLocalDescription(offer);
    awaitingAnswer.current = true;
    send('offer', JSON.stringify(conn.localDescription));
  }, [openConnection, send]);

  const handleSignal = useCallback(
    async (signal: RoomSignal) => {
      const action = decideSignal(role, signal, {
        hasConnection: pc.current !== null,
        hasRemoteDescription: Boolean(pc.current?.remoteDescription),
        awaitingAnswer: awaitingAnswer.current,
      });
      switch (action.kind) {
        case 'restart-offer':
          return makeOffer();
        case 'accept-offer': {
          const conn = openConnection();
          await conn.setRemoteDescription(JSON.parse(action.sdp));
          await flushCandidates();
          const answer = await conn.createAnswer();
          await conn.setLocalDescription(answer);
          send('answer', JSON.stringify(conn.localDescription));
          return;
        }
        case 'accept-answer':
          await pc.current!.setRemoteDescription(JSON.parse(action.sdp));
          awaitingAnswer.current = false;
          return flushCandidates();
        case 'add-candidate':
          return pc.current!.addIceCandidate(JSON.parse(action.candidate)).catch(() => undefined);
        case 'queue-candidate':
          pending.current.push(action.candidate);
          return;
        case 'peer-hung-up':
          closeConnection();
          lastOfferAt.current = null;
          return;
        case 'ignore':
          return;
      }
    },
    [closeConnection, flushCandidates, makeOffer, openConnection, role, send],
  );

  /** Applies a room update: signals in order, then starts or repairs the call if needed. */
  const apply = useCallback(
    async (state: RoomState | JoinRoom) => {
      for (const signal of state.signals) await handleSignal(signal).catch(() => undefined);
      setRoom({ status: state.status, peerOnline: state.peerOnline });
      if (FINAL.has(state.status)) {
        closeConnection();
        return;
      }
      const now = Date.now();
      if (
        shouldOffer({
          role,
          status: state.status,
          peerOnline: state.peerOnline,
          link: linkRef.current,
          lastOfferAt: lastOfferAt.current,
          now,
        })
      )
        await makeOffer().catch(() => undefined);
      // The patient's connection failed: ask the doctor for a fresh offer (not too often).
      if (
        role === 'patient' &&
        linkRef.current === 'failed' &&
        state.peerOnline &&
        now - lastReadyAt.current > OFFER_RETRY_MS
      ) {
        lastReadyAt.current = now;
        send('ready');
      }
    },
    [closeConnection, handleSignal, makeOffer, role, send],
  );

  useEffect(() => {
    stopped.current = false;
    // This run only: a remount (React's development double run, a quick re-render) starts a new
    // run, and the old one must not keep polling or report errors.
    let cancelled = false;
    const done = () => cancelled || stopped.current;
    // Mounted again right after unmounting: still in the room, so don't leave.
    const pending = pendingLeaves.get(consultationId);
    if (pending !== undefined) {
      window.clearTimeout(pending);
      pendingLeaves.delete(consultationId);
    }
    let after = 0;
    const leaveQuietly = () => {
      teleconsultApi.leave(consultationId).catch(() => undefined);
    };
    (async () => {
      let joined: JoinRoom | undefined;
      // A join can lose a race with the other side's heartbeat (409): try again shortly.
      for (let attempt = 1; !joined; attempt++) {
        try {
          joined = await teleconsultApi.join({
            id: consultationId,
            camera: device.camera,
            microphone: device.microphone,
          });
        } catch (e) {
          if (done()) return;
          if (toApiError(e).status === 409 && attempt < 3) {
            await sleep(500 * attempt);
            if (done()) return;
            continue;
          }
          setError(getErrorMessage(e));
          return;
        }
      }
      if (done()) return;
      iceServers.current = joined.iceServers as RTCIceServer[];
      after = joined.lastSeq;
      await apply(joined);
      while (!done()) {
        await sleep(joined.pollIntervalMs);
        if (done()) break;
        try {
          const state = await teleconsultApi.poll({ id: consultationId, after });
          setReconnecting(false);
          after = state.lastSeq;
          await apply(state);
          if (FINAL.has(state.status)) break;
        } catch {
          setReconnecting(true); // keep trying: the network may come back
        }
      }
    })();
    window.addEventListener('pagehide', leaveQuietly);
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', leaveQuietly);
      closeConnection();
      // Leave a moment later, unless the room is mounted again straight away.
      pendingLeaves.set(
        consultationId,
        window.setTimeout(() => {
          pendingLeaves.delete(consultationId);
          leaveQuietly();
        }, LEAVE_DELAY_MS),
      );
    };
    // Joining again only for another consultation; the stream and device flags are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultationId]);

  const toggleMic = () => {
    const next = !micOn;
    localStream?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };
  const toggleCamera = () => {
    const next = !cameraOn;
    localStream?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCameraOn(next);
  };

  const leave = async () => {
    stopped.current = true;
    closeConnection();
    await teleconsultApi.leave(consultationId).catch(() => undefined);
  };

  return {
    phase: room
      ? roomPhase({ role, status: room.status, peerOnline: room.peerOnline, link, wasConnected })
      : role === 'patient'
        ? 'waiting-for-doctor'
        : 'waiting-for-patient',
    status: room?.status ?? null,
    peerOnline: room?.peerOnline ?? false,
    remoteStream,
    error,
    reconnecting,
    micOn,
    cameraOn,
    toggleMic,
    toggleCamera,
    leave,
  };
}
