/** Camera and microphone access for the device check and the call. */

export type DeviceProblem =
  | 'unsupported'
  | 'insecure'
  | 'blocked'
  | 'not-found'
  | 'in-use'
  | 'unknown';

export const DEVICE_PROBLEM_TEXT: Record<DeviceProblem, string> = {
  unsupported: 'This browser cannot make video calls. Please use a recent Chrome, Safari, Edge or Firefox.',
  insecure: 'Video calls need a secure (https) connection. Open the app over https and try again.',
  blocked:
    'Camera or microphone access is blocked. Allow it for this site in your browser settings (the camera icon in the address bar), then try again.',
  'not-found': 'No camera or microphone was found. Connect one, or use another device.',
  'in-use': 'Your camera or microphone is being used by another app. Close that app and try again.',
  unknown: 'We could not start your camera or microphone. Please try again.',
};

/** Maps a getUserMedia failure to something the patient can act on. */
export function describeMediaError(error: unknown): DeviceProblem {
  const name = error instanceof Error || (typeof error === 'object' && error !== null && 'name' in error)
    ? String((error as { name: unknown }).name)
    : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'blocked';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'not-found';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    default:
      return 'unknown';
  }
}

/** Why calls can't work in this browser at all, or null when they can. */
export function environmentProblem(
  env: { isSecureContext: boolean; hasMediaDevices: boolean; hasPeerConnection: boolean } = {
    isSecureContext: typeof window !== 'undefined' && window.isSecureContext,
    hasMediaDevices: typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
    hasPeerConnection: typeof RTCPeerConnection !== 'undefined',
  },
): DeviceProblem | null {
  if (!env.isSecureContext) return 'insecure';
  if (!env.hasMediaDevices || !env.hasPeerConnection) return 'unsupported';
  return null;
}

export interface MediaResult {
  stream: MediaStream | null;
  camera: boolean;
  microphone: boolean;
  problem: DeviceProblem | null;
}

/**
 * Asks for the camera and microphone. When both can't be had, tries the microphone alone, so a
 * patient with a broken or missing camera can still consult by voice.
 */
export async function openMedia(): Promise<MediaResult> {
  const envProblem = environmentProblem();
  if (envProblem) return { stream: null, camera: false, microphone: false, problem: envProblem };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    return { stream, camera: true, microphone: true, problem: null };
  } catch (error) {
    const problem = describeMediaError(error);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return { stream, camera: false, microphone: true, problem };
    } catch {
      return { stream: null, camera: false, microphone: false, problem };
    }
  }
}

export function stopMedia(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop());
}
