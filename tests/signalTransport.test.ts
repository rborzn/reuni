import { afterEach, describe, expect, it } from 'vitest';
import { LanSignalTransport } from '../electron/network/signalTransport';
import type { LanSignalMessage } from '../electron/network/protocol';

const transports: LanSignalTransport[] = [];

afterEach(async () => {
  await Promise.all(transports.splice(0).map((transport) => transport.stop()));
});

function offer(from: string, to: string, roomId = 'room-a'): LanSignalMessage {
  return {
    type: 'lan-signal', version: 1, roomId, sessionId: 'session-1',
    fromParticipantId: from, toParticipantId: to, kind: 'offer', sdp: 'v=0',
  };
}

describe('transporte UDP local de sinalização', () => {
  it('envia uma oferta para o destinatário correto em loopback', async () => {
    let received: LanSignalMessage | undefined;
    const sender = new LanSignalTransport('sender', 'room-a', { onMessage: () => undefined });
    const receiver = new LanSignalTransport('receiver', 'room-a', { onMessage: (message) => { received = message; } });
    transports.push(sender, receiver);
    await sender.start();
    await receiver.start();
    await sender.send(offer('sender', 'receiver'), '127.0.0.1', receiver.listeningPort!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(received).toEqual(offer('sender', 'receiver'));
  });

  it('descarta outra sala ou destinatário e rejeita identidade de envio incompatível', async () => {
    let received = 0;
    const sender = new LanSignalTransport('sender', 'room-a', { onMessage: () => undefined });
    const otherRoomSender = new LanSignalTransport('sender-b', 'room-b', { onMessage: () => undefined });
    const receiver = new LanSignalTransport('receiver', 'room-a', { onMessage: () => { received += 1; } });
    transports.push(sender, otherRoomSender, receiver);
    await sender.start();
    await otherRoomSender.start();
    await receiver.start();
    await sender.send(offer('sender', 'other'), '127.0.0.1', receiver.listeningPort!);
    await otherRoomSender.send(offer('sender-b', 'receiver', 'room-b'), '127.0.0.1', receiver.listeningPort!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(received).toBe(0);
    await expect(Promise.resolve().then(() => sender.send(offer('other', 'receiver'), '127.0.0.1', receiver.listeningPort!))).rejects.toThrow('identidade local');
  });
});
