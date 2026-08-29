import dgram from 'node:dgram';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type {
  IpFamily,
  TestOptions,
  TestReport,
  TestStats,
} from '../../src/types/network';
import type { LabLogger } from './logger';
import { findInterfaceName } from './interfaces';
import { addressFamily, normalizeIpAddress, parseDiagnosticMessage, serializeMessage, validatePort } from './protocol';

interface ActiveTest {
  stopped: boolean;
  sockets: Set<dgram.Socket | net.Socket>;
}

interface PingResult {
  received: boolean;
  rttMs?: number;
  localAddress: string;
  localPort: number;
  error?: string;
}

export class ClientTestManager {
  private readonly active = new Map<string, ActiveTest>();

  constructor(
    private readonly logger: LabLogger,
    private readonly onProgress: (stats: TestStats) => void,
    private readonly onComplete: (report: TestReport) => void,
  ) {}

  start(rawOptions: TestOptions): string {
    const destination = normalizeIpAddress(rawOptions.destination);
    addressFamily(destination);
    validatePort(rawOptions.port);
    const testId = randomUUID();
    const options: TestOptions = {
      ...rawOptions,
      destination,
      timeoutMs: clamp(rawOptions.timeoutMs ?? 2_000, 250, 30_000),
      intervalMs: clamp(rawOptions.intervalMs ?? 1_000, 100, 60_000),
    };
    this.active.set(testId, { stopped: false, sockets: new Set() });
    void this.run(testId, options);
    return testId;
  }

  stop(testId: string): boolean {
    const test = this.active.get(testId);
    if (!test) return false;
    test.stopped = true;
    for (const socket of test.sockets) {
      if ('destroy' in socket) socket.destroy();
      else {
        try { socket.close(); } catch { /* o callback do teste concluirá pelo timeout */ }
      }
    }
    test.sockets.clear();
    return true;
  }

  stopAll(): void {
    for (const id of this.active.keys()) this.stop(id);
  }

  private async run(testId: string, options: TestOptions): Promise<void> {
    const active = this.active.get(testId);
    if (!active) return;
    const rtts: number[] = [];
    let sent = 0;
    let received = 0;
    let observedError: string | undefined;
    let localAddress = '';
    let localPort = 0;
    const targetCount = options.mode === 'single' ? 1 : options.mode === 'ten' ? 10 : Number.POSITIVE_INFINITY;

    this.logger.add({
      level: 'info', protocol: options.protocol, remoteAddress: options.destination,
      port: options.port, result: `Teste ${options.mode} iniciado`,
    });

    while (!active.stopped && sent < targetCount) {
      sent += 1;
      try {
        const result = options.protocol === 'udp'
          ? await this.pingUdp(testId, options)
          : await this.pingTcp(testId, options);
        localAddress = result.localAddress || localAddress;
        localPort = result.localPort || localPort;
        if (result.received && result.rttMs !== undefined) {
          received += 1;
          rtts.push(result.rttMs);
          this.logger.add({
            level: 'success', protocol: options.protocol, localAddress,
            interfaceName: findInterfaceName(localAddress),
            remoteAddress: options.destination, port: options.port,
            result: `PONG recebido; RTT ${result.rttMs.toFixed(1)} ms`,
          });
        } else if (!active.stopped) {
          observedError = result.error ?? 'Tempo limite sem resposta';
          this.logger.add({
            level: 'warn', protocol: options.protocol, localAddress,
            interfaceName: findInterfaceName(localAddress),
            remoteAddress: options.destination, port: options.port,
            result: `Sem PONG: ${observedError}`,
          });
        }
      } catch (error) {
        if (!active.stopped) {
          observedError = messageOf(error);
          this.logger.add({
            level: 'error', protocol: options.protocol, remoteAddress: options.destination,
            port: options.port, result: `Falha observada: ${observedError}`,
          });
        }
      }

      this.onProgress(createStats(testId, sent, received, rtts, !active.stopped && sent < targetCount));
      if (!active.stopped && sent < targetCount) await delay(options.intervalMs ?? 1_000);
    }

    const packetsLost = sent - received;
    const stopped = active.stopped;
    const familyNumber = addressFamily(options.destination);
    const report: TestReport = {
      timestamp: new Date().toISOString(),
      testId,
      test: describeTest(options.destination, options.protocol),
      protocol: options.protocol,
      addressFamily: familyNumber === 4 ? 'IPv4' : 'IPv6',
      local: { address: localAddress || (familyNumber === 4 ? '0.0.0.0' : '::'), port: localPort },
      remote: { address: options.destination, port: options.port },
      packetsSent: sent,
      packetsReceived: received,
      packetsLost,
      packetLoss: sent ? (packetsLost / sent) * 100 : 0,
      averageRttMs: average(rtts),
      minRttMs: rtts.length ? Math.min(...rtts) : null,
      maxRttMs: rtts.length ? Math.max(...rtts) : null,
      result: stopped ? 'stopped' : received === sent ? 'success' : received ? 'partial' : 'failure',
      ...(observedError ? { observedError } : {}),
      serverExternal: 'none',
      ...(options.experiment === 'EXP-003' ? {
        experiment: 'EXP-003' as const,
        method: 'upnp' as const,
        externalNetworkDeclared: true,
        externalConnectivityConfirmed: received > 0,
        rttMs: average(rtts),
      } : {}),
    };
    this.active.delete(testId);
    this.onProgress(createStats(testId, sent, received, rtts, false));
    this.onComplete(report);
    this.logger.add({
      level: report.result === 'success' ? 'success' : report.result === 'failure' ? 'error' : 'warn',
      protocol: options.protocol, localAddress: report.local.address,
      remoteAddress: options.destination, port: options.port,
      result: `Teste concluído: ${report.result}; perda ${report.packetLoss.toFixed(1)}%`,
    });
  }

  private pingUdp(testId: string, options: TestOptions): Promise<PingResult> {
    return new Promise((resolve) => {
      const active = this.active.get(testId);
      if (!active) return resolve({ received: false, localAddress: '', localPort: 0, error: 'Teste encerrado' });
      const family = addressFamily(options.destination);
      const socket = dgram.createSocket(family === 4 ? 'udp4' : 'udp6');
      active.sockets.add(socket);
      const id = randomUUID();
      const message = serializeMessage({ type: 'ping', id, timestamp: Date.now() });
      const started = performance.now();
      let settled = false;

      const finish = (result: PingResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        active.sockets.delete(socket);
        try { socket.close(); } catch { /* already closed during cancellation */ }
        resolve(result);
      };
      const timer = setTimeout(() => {
        const local = safeUdpAddress(socket, family);
        finish({ received: false, ...local, error: 'Tempo limite sem resposta UDP' });
      }, options.timeoutMs);
      socket.on('message', (data, remote) => {
        const parsed = parseDiagnosticMessage(data);
        if (parsed?.type !== 'pong' || parsed.id !== id) return;
        const local = safeUdpAddress(socket, family);
        this.logger.add({
          level: 'info', protocol: 'udp', localAddress: local.localAddress,
          interfaceName: findInterfaceName(local.localAddress),
          remoteAddress: remote.address, port: remote.port, sizeBytes: data.byteLength,
          result: `Pacote PONG correlacionado (${id})`,
        });
        finish({ received: true, rttMs: performance.now() - started, ...local });
      });
      socket.on('error', (error) => {
        const local = safeUdpAddress(socket, family);
        finish({ received: false, ...local, error: error.message });
      });
      socket.on('close', () => {
        if (!settled) finish({ received: false, ...safeUdpAddress(socket, family), error: 'Socket UDP encerrado' });
      });
      socket.bind(0, family === 4 ? '0.0.0.0' : '::', () => {
        const local = safeUdpAddress(socket, family);
        this.logger.add({
          level: 'info', protocol: 'udp', localAddress: local.localAddress,
          interfaceName: findInterfaceName(local.localAddress),
          remoteAddress: options.destination, port: options.port, sizeBytes: message.byteLength,
          result: `PING enviado (${id})`,
        });
        socket.send(message, options.port, options.destination, (error) => {
          if (error) finish({ received: false, ...local, error: error.message });
        });
      });
    });
  }

  private pingTcp(testId: string, options: TestOptions): Promise<PingResult> {
    return new Promise((resolve) => {
      const active = this.active.get(testId);
      if (!active) return resolve({ received: false, localAddress: '', localPort: 0, error: 'Teste encerrado' });
      const socket = net.createConnection({ host: options.destination, port: options.port });
      active.sockets.add(socket);
      const id = randomUUID();
      const payload = `${JSON.stringify({ type: 'ping', id, timestamp: Date.now() })}\n`;
      const started = performance.now();
      let pending = '';
      let settled = false;

      const local = (): Pick<PingResult, 'localAddress' | 'localPort'> => ({
        localAddress: socket.localAddress ?? '',
        localPort: socket.localPort ?? 0,
      });
      const finish = (result: PingResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        active.sockets.delete(socket);
        socket.destroy();
        resolve(result);
      };
      const timer = setTimeout(() => finish({ received: false, ...local(), error: 'Tempo limite sem resposta TCP' }), options.timeoutMs);
      socket.setEncoding('utf8');
      socket.on('connect', () => {
        this.logger.add({
          level: 'info', protocol: 'tcp', localAddress: socket.localAddress,
          interfaceName: findInterfaceName(socket.localAddress),
          remoteAddress: options.destination, port: options.port, sizeBytes: Buffer.byteLength(payload),
          result: `Conexão aberta e PING enviado (${id})`,
        });
        socket.write(payload);
      });
      socket.on('data', (chunk) => {
        pending += chunk;
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) {
          const parsed = parseDiagnosticMessage(line);
          if (parsed?.type === 'pong' && parsed.id === id) {
            finish({ received: true, rttMs: performance.now() - started, ...local() });
            return;
          }
        }
      });
      socket.on('error', (error) => finish({ received: false, ...local(), error: error.message }));
      socket.on('close', () => {
        if (!settled) finish({ received: false, ...local(), error: 'Conexão TCP encerrada sem PONG' });
      });
    });
  }
}

function createStats(testId: string, sent: number, received: number, rtts: number[], running: boolean): TestStats {
  const lost = sent - received;
  return {
    testId,
    packetsSent: sent,
    packetsReceived: received,
    packetsLost: lost,
    packetLossPercent: sent ? (lost / sent) * 100 : 0,
    ...(rtts.length ? { lastRttMs: rtts[rtts.length - 1], averageRttMs: average(rtts) ?? undefined } : {}),
    running,
  };
}

function safeUdpAddress(socket: dgram.Socket, family: 4 | 6): Pick<PingResult, 'localAddress' | 'localPort'> {
  try {
    const info = socket.address();
    return { localAddress: info.address, localPort: info.port };
  } catch {
    return { localAddress: family === 4 ? '0.0.0.0' : '::', localPort: 0 };
  }
}

function describeTest(destination: string, protocol: 'udp' | 'tcp'): string {
  const family: IpFamily = addressFamily(destination) === 4 ? 'IPv4' : 'IPv6';
  return `${family === 'IPv4' ? 'lan-or-ipv4' : 'ipv6-direct'}-${protocol}`;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
