import { afterEach, describe, expect, it, vi } from 'vitest';

import { describeMediaError, environmentProblem, openMedia, stopMedia } from './devices';

const named = (name: string) => Object.assign(new Error(name), { name });

describe('describeMediaError', () => {
  it('maps browser errors to something the patient can act on', () => {
    expect(describeMediaError(named('NotAllowedError'))).toBe('blocked');
    expect(describeMediaError({ name: 'PermissionDeniedError' })).toBe('blocked');
    expect(describeMediaError(named('NotFoundError'))).toBe('not-found');
    expect(describeMediaError(named('OverconstrainedError'))).toBe('not-found');
    expect(describeMediaError(named('NotReadableError'))).toBe('in-use');
    expect(describeMediaError(named('Weird'))).toBe('unknown');
    expect(describeMediaError('nope')).toBe('unknown');
    expect(describeMediaError(null)).toBe('unknown');
  });
});

describe('environmentProblem', () => {
  it('needs https, camera access and WebRTC', () => {
    const ok = { isSecureContext: true, hasMediaDevices: true, hasPeerConnection: true };
    expect(environmentProblem(ok)).toBeNull();
    expect(environmentProblem({ ...ok, isSecureContext: false })).toBe('insecure');
    expect(environmentProblem({ ...ok, hasMediaDevices: false })).toBe('unsupported');
    expect(environmentProblem({ ...ok, hasPeerConnection: false })).toBe('unsupported');
  });
});

describe('openMedia', () => {
  const track = () => ({ stop: vi.fn() });
  const fakeStream = (tracks = [track()]) => ({ getTracks: () => tracks }) as unknown as MediaStream;

  const setup = (getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>) => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('RTCPeerConnection', class {});
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(getUserMedia) } });
  };
  afterEach(() => vi.unstubAllGlobals());

  it('opens camera and microphone', async () => {
    const stream = fakeStream();
    setup(async () => stream);
    expect(await openMedia()).toEqual({ stream, camera: true, microphone: true, problem: null });
  });

  it('falls back to the microphone alone when the camera fails (audio-only consultation)', async () => {
    const audio = fakeStream();
    setup(async (c) => {
      if (c.video) throw named('NotReadableError');
      return audio;
    });
    expect(await openMedia()).toEqual({ stream: audio, camera: false, microphone: true, problem: 'in-use' });
  });

  it('reports the problem when nothing can be opened', async () => {
    setup(async () => {
      throw named('NotAllowedError');
    });
    expect(await openMedia()).toEqual({ stream: null, camera: false, microphone: false, problem: 'blocked' });
  });

  it("doesn't ask at all on an insecure page", async () => {
    setup(async () => fakeStream());
    vi.stubGlobal('isSecureContext', false);
    expect((await openMedia()).problem).toBe('insecure');
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it('stopMedia releases every track and accepts nothing', () => {
    const tracks = [track(), track()];
    stopMedia(fakeStream(tracks));
    stopMedia(null);
    expect(tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true);
  });
});
