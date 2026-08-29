import { afterEach, describe, expect, it } from 'vitest';
import type { TestReport } from '../src/types/network';
import { ClientTestManager } from '../electron/network/client';
import { HostManager } from '../electron/network/host';
import { LabLogger } from '../electron/network/logger';

const hosts: HostManager[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.stop()));
});

describe('PING/PONG local', () => {
  it.each(['udp', 'tcp'] as const)('mede RTT por %s', async (protocol) => {
    const logger = new LabLogger();
    const host = new HostManager(logger, () => undefined);
    hosts.push(host);
    const state = await host.start({ protocol, address: '127.0.0.1', port: 0 });

    const report = await new Promise<TestReport>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Teste não terminou')), 8_000);
      const client = new ClientTestManager(logger, () => undefined, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
      client.start({ protocol, destination: '127.0.0.1', port: state.port!, mode: 'single', intervalMs: 10, timeoutMs: 2_000 });
    });

    expect(report.result).toBe('success');
    expect(report.packetsSent).toBe(1);
    expect(report.packetsReceived).toBe(1);
    expect(report.packetLoss).toBe(0);
    expect(report.averageRttMs).not.toBeNull();
    expect(report.serverExternal).toBe('none');
  });
});
