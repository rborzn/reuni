export type CaptureKind = 'camera' | 'microphone' | 'screen';
export type CaptureQuality = 'full-hd' | '720p';
export type CaptureState = 'idle' | 'permission' | 'connecting' | 'active' | 'ended' | 'error';

export interface VideoPreset {
  width: number;
  height: number;
  frameRate: number;
}

export const VIDEO_PRESETS: Record<CaptureQuality, VideoPreset> = {
  'full-hd': { width: 1920, height: 1080, frameRate: 15 },
  '720p': { width: 1280, height: 720, frameRate: 30 },
};

export interface CaptureRequest {
  kind: CaptureKind;
  quality: CaptureQuality;
  constraints: MediaStreamConstraints | DisplayMediaStreamOptions;
}

export type CaptureTransition =
  | { type: 'request-permission' }
  | { type: 'permission-granted' }
  | { type: 'permission-denied'; message?: string }
  | { type: 'connected' }
  | { type: 'ended' }
  | { type: 'failed'; message: string };

export interface CaptureStatus {
  state: CaptureState;
  error?: string;
}

export function buildCaptureRequest(kind: CaptureKind, quality: CaptureQuality): CaptureRequest {
  const preset = VIDEO_PRESETS[quality];
  const video = {
    width: { ideal: preset.width, max: preset.width },
    height: { ideal: preset.height, max: preset.height },
    frameRate: { ideal: preset.frameRate, max: preset.frameRate },
  };

  if (kind === 'microphone') return { kind, quality, constraints: { audio: true, video: false } };
  if (kind === 'screen') return { kind, quality, constraints: { video, audio: false } };
  return { kind, quality, constraints: { audio: true, video } };
}

export function transitionCapture(status: CaptureStatus, event: CaptureTransition): CaptureStatus {
  if (event.type === 'request-permission' && ['idle', 'ended', 'error'].includes(status.state)) return { state: 'permission' };
  if (event.type === 'permission-granted' && status.state === 'permission') return { state: 'connecting' };
  if (event.type === 'connected' && status.state === 'connecting') return { state: 'active' };
  if (event.type === 'ended' && status.state !== 'idle') return { state: 'ended' };
  if (event.type === 'permission-denied' && status.state === 'permission') return { state: 'error', error: event.message ?? 'permissão recusada' };
  if (event.type === 'failed') return { state: 'error', error: event.message };
  return status;
}

export async function requestCapture(
  kind: CaptureKind,
  quality: CaptureQuality,
  devices: Pick<MediaDevices, 'getUserMedia' | 'getDisplayMedia'>,
): Promise<MediaStream> {
  const request = buildCaptureRequest(kind, quality);
  if (kind === 'screen') return devices.getDisplayMedia(request.constraints as DisplayMediaStreamOptions);
  return devices.getUserMedia(request.constraints as MediaStreamConstraints);
}
