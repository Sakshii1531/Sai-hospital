import { describe, expect, it } from 'vitest';

import { decideSignal, OFFER_RETRY_MS, roomPhase, shouldOffer, type ConnectionFacts } from './room-protocol';

const fresh: ConnectionFacts = { hasConnection: false, hasRemoteDescription: false, awaitingAnswer: false };
const connecting: ConnectionFacts = {
  hasConnection: true,
  hasRemoteDescription: false,
  awaitingAnswer: true,
};
const live: ConnectionFacts = { hasConnection: true, hasRemoteDescription: true, awaitingAnswer: false };

describe('decideSignal', () => {
  it('ignores our own signals echoed back', () => {
    expect(decideSignal('doctor', { from: 'doctor', type: 'ready' }, fresh)).toEqual({ kind: 'ignore' });
    expect(decideSignal('patient', { from: 'patient', type: 'offer', payload: 'sdp' }, fresh)).toEqual({
      kind: 'ignore',
    });
  });

  it("restarts the call when the patient (re)enters: the doctor offers, the patient doesn't", () => {
    expect(decideSignal('doctor', { from: 'patient', type: 'ready' }, live)).toEqual({
      kind: 'restart-offer',
    });
    expect(decideSignal('patient', { from: 'doctor', type: 'ready' }, fresh)).toEqual({ kind: 'ignore' });
  });

  it('only the patient accepts offers, and only with an SDP', () => {
    expect(decideSignal('patient', { from: 'doctor', type: 'offer', payload: 'v=0' }, fresh)).toEqual({
      kind: 'accept-offer',
      sdp: 'v=0',
    });
    expect(decideSignal('patient', { from: 'doctor', type: 'offer' }, fresh)).toEqual({ kind: 'ignore' });
    expect(decideSignal('doctor', { from: 'patient', type: 'offer', payload: 'v=0' }, fresh)).toEqual({
      kind: 'ignore',
    });
  });

  it('the doctor takes an answer only while waiting for one (a stale answer is dropped)', () => {
    expect(decideSignal('doctor', { from: 'patient', type: 'answer', payload: 'a' }, connecting)).toEqual({
      kind: 'accept-answer',
      sdp: 'a',
    });
    expect(decideSignal('doctor', { from: 'patient', type: 'answer', payload: 'a' }, live)).toEqual({
      kind: 'ignore',
    });
  });

  it('queues ICE candidates until the remote description is set, and drops them with no connection', () => {
    const candidate = { from: 'doctor' as const, type: 'candidate' as const, payload: '{"candidate":"x"}' };
    expect(decideSignal('patient', candidate, fresh)).toEqual({ kind: 'ignore' });
    expect(decideSignal('patient', candidate, { ...live, hasRemoteDescription: false })).toEqual({
      kind: 'queue-candidate',
      candidate: candidate.payload,
    });
    expect(decideSignal('patient', candidate, live)).toEqual({
      kind: 'add-candidate',
      candidate: candidate.payload,
    });
    expect(decideSignal('patient', { ...candidate, payload: undefined }, live)).toEqual({ kind: 'ignore' });
  });

  it('a hang-up from the other side closes the connection', () => {
    expect(decideSignal('patient', { from: 'doctor', type: 'hangup' }, live)).toEqual({
      kind: 'peer-hung-up',
    });
    expect(decideSignal('doctor', { from: 'patient', type: 'hangup' }, live)).toEqual({
      kind: 'peer-hung-up',
    });
  });
});

describe('shouldOffer', () => {
  const base = {
    role: 'doctor' as const,
    status: 'in_progress' as const,
    peerOnline: true,
    link: 'none' as const,
    lastOfferAt: null,
    now: 100_000,
  };

  it('offers once the call is running and the patient is there', () => {
    expect(shouldOffer(base)).toBe(true);
  });

  it('never for the patient, before the call starts, or with the patient away', () => {
    expect(shouldOffer({ ...base, role: 'patient' })).toBe(false);
    expect(shouldOffer({ ...base, status: 'waiting' })).toBe(false);
    expect(shouldOffer({ ...base, peerOnline: false })).toBe(false);
  });

  it('not while connected', () => {
    expect(shouldOffer({ ...base, link: 'connected', lastOfferAt: 0 })).toBe(false);
  });

  it('retries an unanswered or failed offer only after a pause', () => {
    expect(shouldOffer({ ...base, link: 'connecting', lastOfferAt: base.now - 1000 })).toBe(false);
    expect(shouldOffer({ ...base, link: 'connecting', lastOfferAt: base.now - OFFER_RETRY_MS })).toBe(true);
    expect(shouldOffer({ ...base, link: 'failed', lastOfferAt: base.now - OFFER_RETRY_MS - 1 })).toBe(true);
  });
});

describe('roomPhase', () => {
  const base = {
    role: 'patient' as const,
    status: 'scheduled' as const,
    peerOnline: false,
    link: 'none' as const,
    wasConnected: false,
  };

  it('waiting room for each side until both are in', () => {
    expect(roomPhase(base)).toBe('waiting-for-doctor');
    expect(roomPhase({ ...base, status: 'waiting' })).toBe('waiting-for-doctor');
    expect(roomPhase({ ...base, role: 'doctor', status: 'waiting' })).toBe('waiting-for-patient');
  });

  it('connecting, then connected', () => {
    expect(roomPhase({ ...base, status: 'in_progress', peerOnline: true })).toBe('connecting');
    expect(roomPhase({ ...base, status: 'in_progress', peerOnline: true, link: 'connected' })).toBe(
      'connected',
    );
  });

  it('a drop after being connected is a disconnection, not a slow start', () => {
    expect(roomPhase({ ...base, status: 'in_progress', peerOnline: false, wasConnected: true })).toBe(
      'peer-disconnected',
    );
    expect(
      roomPhase({ ...base, status: 'in_progress', peerOnline: true, link: 'failed', wasConnected: true }),
    ).toBe('peer-disconnected');
    expect(roomPhase({ ...base, status: 'in_progress', peerOnline: true, link: 'failed' })).toBe(
      'connecting',
    );
  });

  it('tells the patient when the doctor is unavailable', () => {
    expect(roomPhase({ ...base, status: 'doctor_unavailable' })).toBe('doctor-unavailable');
  });

  it('ends for completed, cancelled, missed and expired consultations', () => {
    for (const status of ['completed', 'cancelled', 'missed', 'expired'] as const)
      expect(roomPhase({ ...base, status, peerOnline: true, link: 'connected', wasConnected: true })).toBe(
        'ended',
      );
  });
});
