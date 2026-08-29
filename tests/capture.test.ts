import { describe, expect, it, vi } from 'vitest';
import {
  buildCaptureRequest,
  requestCapture,
  transitionCapture,
  VIDEO_PRESETS,
  type CaptureStatus,
} from '../src/media/capture';

describe('presets de captura M6', () => {
  it('limita Full HD a 15 fps', () => {
    expect(VIDEO_PRESETS['full-hd']).toEqual({ width: 1920, height: 1080, frameRate: 15 });
    const request = buildCaptureRequest('camera', 'full-hd');
    expect(request.constraints.video).toMatchObject({ width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 15 } });
  });

  it('limita 720p a 30 fps', () => {
    expect(VIDEO_PRESETS['720p']).toEqual({ width: 1280, height: 720, frameRate: 30 });
    const request = buildCaptureRequest('camera', '720p');
    expect(request.constraints.video).toMatchObject({ width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 30 } });
  });

  it('separa câmera, microfone e tela nas constraints', () => {
    expect(buildCaptureRequest('camera', '720p').constraints).toMatchObject({ audio: true, video: expect.any(Object) });
    expect(buildCaptureRequest('microphone', '720p').constraints).toEqual({ audio: true, video: false });
    expect(buildCaptureRequest('screen', '720p').constraints).toMatchObject({ audio: false, video: expect.any(Object) });
  });
});

describe('estados de permissão e mídia M6', () => {
  const idle: CaptureStatus = { state: 'idle' };

  it('percorre idle -> permission -> connecting -> active', () => {
    const permission = transitionCapture(idle, { type: 'request-permission' });
    const connecting = transitionCapture(permission, { type: 'permission-granted' });
    expect(transitionCapture(connecting, { type: 'connected' })).toEqual({ state: 'active' });
  });

  it('expõe permissão recusada e falha', () => {
    const permission = transitionCapture(idle, { type: 'request-permission' });
    expect(transitionCapture(permission, { type: 'permission-denied', message: 'sem câmera' })).toEqual({ state: 'error', error: 'sem câmera' });
    expect(transitionCapture(idle, { type: 'failed', message: 'dispositivo ausente' })).toEqual({ state: 'error', error: 'dispositivo ausente' });
  });

  it('encerra a captura e permite nova solicitação', () => {
    const active = { state: 'active' } as const;
    const ended = transitionCapture(active, { type: 'ended' });
    expect(ended.state).toBe('ended');
    expect(transitionCapture(ended, { type: 'request-permission' }).state).toBe('permission');
  });
});

describe('adaptador de dispositivos', () => {
  it('usa getUserMedia para câmera/microfone e getDisplayMedia para tela', async () => {
    const stream = {} as MediaStream;
    const devices = { getUserMedia: vi.fn().mockResolvedValue(stream), getDisplayMedia: vi.fn().mockResolvedValue(stream) };
    await expect(requestCapture('camera', 'full-hd', devices)).resolves.toBe(stream);
    expect(devices.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: true }));
    await expect(requestCapture('screen', '720p', devices)).resolves.toBe(stream);
    expect(devices.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
  });
});
