/**
 * How the two browsers agree on a call (WebRTC signalling), as pure decisions so every case is
 * testable without a browser:
 *
 * - The doctor always makes the offer; the patient always answers. No "glare" (both offering).
 * - Whoever enters the room sends "ready". When the doctor gets the patient's "ready" (the patient
 *   joined or rejoined after a dropped connection), they start a fresh connection with a new offer.
 * - ICE candidates that arrive before the remote description are queued and added after it.
 * - "hangup" closes the connection; the call can be started again by the next "ready".
 */
import type { ConsultationStatus, RoomSignal } from '@/types/api';

export type Role = 'patient' | 'doctor';

/** What the room hook should do with a signal. */
export type SignalAction =
  | { kind: 'restart-offer' }
  | { kind: 'accept-offer'; sdp: string }
  | { kind: 'accept-answer'; sdp: string }
  | { kind: 'add-candidate'; candidate: string }
  | { kind: 'queue-candidate'; candidate: string }
  | { kind: 'peer-hung-up' }
  | { kind: 'ignore' };

export interface ConnectionFacts {
  /** A peer connection exists. */
  hasConnection: boolean;
  /** Its remote description is set (candidates can be added). */
  hasRemoteDescription: boolean;
  /** The doctor is waiting for the answer to their offer. */
  awaitingAnswer: boolean;
}

export function decideSignal(
  role: Role,
  signal: Pick<RoomSignal, 'type' | 'payload' | 'from'>,
  facts: ConnectionFacts,
): SignalAction {
  if (signal.from === role) return { kind: 'ignore' }; // never our own
  switch (signal.type) {
    case 'ready':
      return role === 'doctor' ? { kind: 'restart-offer' } : { kind: 'ignore' };
    case 'offer':
      return role === 'patient' && signal.payload
        ? { kind: 'accept-offer', sdp: signal.payload }
        : { kind: 'ignore' };
    case 'answer':
      return role === 'doctor' && signal.payload && facts.awaitingAnswer
        ? { kind: 'accept-answer', sdp: signal.payload }
        : { kind: 'ignore' };
    case 'candidate':
      if (!signal.payload || !facts.hasConnection) return { kind: 'ignore' };
      return facts.hasRemoteDescription
        ? { kind: 'add-candidate', candidate: signal.payload }
        : { kind: 'queue-candidate', candidate: signal.payload };
    case 'hangup':
      return { kind: 'peer-hung-up' };
  }
}

export type LinkState = 'none' | 'connecting' | 'connected' | 'failed';

/** Wait this long before offering again when a connection doesn't come up (ms). */
export const OFFER_RETRY_MS = 12_000;

/**
 * Whether the doctor should (re)start the call now: the consultation is running, the patient is
 * in the room, and there is no working connection (none yet, it failed, or an offer got no
 * answer for a while: e.g. a lost signal).
 */
export function shouldOffer(input: {
  role: Role;
  status: ConsultationStatus;
  peerOnline: boolean;
  link: LinkState;
  lastOfferAt: number | null;
  now: number;
}) {
  if (input.role !== 'doctor' || input.status !== 'in_progress' || !input.peerOnline) return false;
  if (input.link === 'connected') return false;
  if (input.lastOfferAt === null) return true;
  return input.now - input.lastOfferAt >= OFFER_RETRY_MS;
}

/** What the person in the room sees, from what the server and the connection say. */
export type RoomPhase =
  | 'waiting-for-doctor'
  | 'waiting-for-patient'
  | 'connecting'
  | 'connected'
  | 'peer-disconnected'
  | 'doctor-unavailable'
  | 'ended';

export function roomPhase(input: {
  role: Role;
  status: ConsultationStatus;
  peerOnline: boolean;
  link: LinkState;
  /** The call was connected at some point (so a drop is a disconnection, not a slow start). */
  wasConnected: boolean;
}): RoomPhase {
  const { role, status, peerOnline, link, wasConnected } = input;
  if (status === 'completed' || status === 'cancelled' || status === 'missed' || status === 'expired')
    return 'ended';
  if (status === 'doctor_unavailable' && !(role === 'doctor' && peerOnline)) return 'doctor-unavailable';
  if (status === 'scheduled' || status === 'waiting' || !peerOnline) {
    if (status === 'in_progress' && wasConnected) return 'peer-disconnected';
    return role === 'patient' ? 'waiting-for-doctor' : 'waiting-for-patient';
  }
  if (link === 'connected') return 'connected';
  if (link === 'failed' && wasConnected) return 'peer-disconnected';
  return 'connecting';
}
