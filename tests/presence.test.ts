import dgram from 'node:dgram';
import { afterEach, describe, expect, it } from 'vitest';
import { LabLogger } from '../electron/network/logger';
import { PresenceManager, PresenceRegistry } from '../electron/network/presence';
import { parsePresenceMessage, serializePresenceMessage } from '../electron/network/protocol';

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
    await manager.start('sala-local', 'Computador A');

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
