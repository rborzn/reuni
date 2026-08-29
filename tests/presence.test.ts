import dgram from 'node:dgram';
import { afterEach, describe, expect, it } from 'vitest';
import { LabLogger } from '../electron/network/logger';
import { PresenceManager, PresenceRegistry } from '../electron/network/presence';
import { parsePresenceMessage, serializeLanSignalMessage, serializePresenceMessage, type LanSignalMessage } from '../electron/network/protocol';

const managers: PresenceManager[] = [];

afterEach(async () => {
  await Promise.all(managers.splice(0).map((manager) => manager.stop()));
});

describe('presença LAN', () => {
  it('mantém participante enquanto o TTL não expirou', () => {
    const registry = new PresenceRegistry();
    const message = parsePresenceMessage(JSON.stringify({
      type: 'presence', version: 1, status: 'online', roomId: 'sala-local', participantId: 'p-1',
      displayName: 'Notebook', timestamp: 1_000, ttlMs: 9_000,
    }));
    expect(message).not.toBeNull();
    registry.upsert(message!, '192.168.1.20', 45822, 1_000);
    expect(registry.list(10_000)).toHaveLength(1);
    expect(registry.list(10_001)).toHaveLength(0);
  });

  it('preserva a porta de sinalização anunciada pelo participante', () => {
    const registry = new PresenceRegistry();
    const message = parsePresenceMessage(JSON.stringify({
      type: 'presence', version: 1, status: 'online', roomId: 'sala-local', participantId: 'p-1',
      displayName: 'Notebook', timestamp: 1_000, ttlMs: 9_000, signalPort: 45823,
    }));
    expect(message).not.toBeNull();
    registry.upsert(message!, '192.168.1.20', 45822, 1_000);
    expect(registry.list(1_000)[0]?.signalPort).toBe(45823);
  });

  it('preserva a porta de arquivos anunciada pelo participante', () => {
    const registry = new PresenceRegistry();
    const message = parsePresenceMessage(JSON.stringify({
      type: 'presence', version: 1, status: 'online', roomId: 'sala-local', participantId: 'p-1',
      displayName: 'Notebook', timestamp: 1_000, ttlMs: 9_000, fileTransferPort: 45824,
    }));
    expect(message).not.toBeNull();
    registry.upsert(message!, '192.168.1.20', 45822, 1_000);
    expect(registry.list(1_000)[0]?.fileTransferPort).toBe(45824);
  });

  it('remove imediatamente um participante que anuncia saída', () => {
    const registry = new PresenceRegistry();
    const online = parsePresenceMessage(JSON.stringify({
      type: 'presence', version: 1, status: 'online', roomId: 'sala-local', participantId: 'p-1',
      displayName: 'Notebook', timestamp: 1_000, ttlMs: 9_000,
    }));
    const offline = { ...online!, status: 'offline' as const };
    registry.upsert(online!, '192.168.1.20', 45822, 1_000);
    registry.upsert(offline, '192.168.1.20', 45822, 2_000);
    expect(registry.list(2_000)).toEqual([]);
  });

  it('recebe um anúncio UDP na sala correta', async () => {
    const states: ReturnType<PresenceManager['getState']>[] = [];
    const port = await freeUdpPort();
    const manager = new PresenceManager(new LabLogger(), (state) => states.push(state), {
      port,
      targets: () => [],
    });
    managers.push(manager);
    await manager.start('sala-local', 'Computador A', port + 1);
    expect(manager.getState().participants.find((participant) => participant.isLocal)?.signalPort).toBe(port + 1);

    const sender = dgram.createSocket('udp4');
    const send = async (roomId: string): Promise<void> => {
      const payload = serializePresenceMessage({
        type: 'presence', version: 1, status: 'online', roomId, participantId: 'remote-1',
        displayName: 'Computador B', timestamp: Date.now(), ttlMs: 9_000,
      });
      await new Promise<void>((resolve, reject) => sender.send(payload, port, '127.0.0.1', (error) => error ? reject(error) : resolve()));
    };
    await send('outra-sala');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(manager.getState().participants.some((participant) => participant.participantId === 'remote-1')).toBe(false);
    await send('sala-local');
    await waitFor(() => states.some((state) => state.participants.some((participant) => participant.participantId === 'remote-1')));
    sender.close();

    expect(manager.getState().participants.map((participant) => participant.displayName)).toContain('Computador B');
    expect(manager.getState().participants.find((participant) => !participant.isLocal)?.signalPort).toBeUndefined();
  });

  it('inicia e encerra o transporte de sinalização junto com a presença', async () => {
    const presencePort = await freeUdpPort();
    let signalPort = await freeUdpPort();
    while (signalPort === presencePort) signalPort = await freeUdpPort();
    let received: LanSignalMessage | undefined;
    const manager = new PresenceManager(new LabLogger(), () => undefined, {
      port: presencePort,
      signalPort,
      targets: () => [],
      onSignalMessage: (message) => { received = message; },
    });
    managers.push(manager);
    const state = await manager.start('sala-local', 'Computador A');
    const localParticipantId = state.participants.find((participant) => participant.isLocal)?.participantId;
    expect(localParticipantId).toBeTruthy();
    expect(state.participants.find((participant) => participant.isLocal)?.signalPort).toBe(signalPort);

    const sender = dgram.createSocket('udp4');
    const message: LanSignalMessage = {
      type: 'lan-signal', version: 1, roomId: 'sala-local', sessionId: 'sessao-1',
      fromParticipantId: 'remote-1', toParticipantId: localParticipantId!, kind: 'offer', sdp: 'v=0',
    };
    await new Promise<void>((resolve, reject) => {
      sender.send(serializeLanSignalMessage(message), signalPort, '127.0.0.1', (error) => error ? reject(error) : resolve());
    });
    await waitFor(() => received?.sessionId === 'sessao-1');
    expect(received).toEqual(message);
    await new Promise<void>((resolve) => sender.close(() => resolve()));
  });
});

async function freeUdpPort(): Promise<number> {
  const socket = dgram.createSocket('udp4');
  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(0, '127.0.0.1', () => resolve());
  });
  const port = (socket.address() as dgram.AddressInfo).port;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  return port;
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  expect(predicate()).toBe(true);
}
