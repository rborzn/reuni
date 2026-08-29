import dgram from 'node:dgram';
import { randomUUID } from 'node:crypto';
import type { PresenceParticipant, PresenceState } from '../../src/types/network';
import { listLanBroadcastTargets, type PresenceTarget } from './interfaces';
import type { LabLogger } from './logger';
import { LanSignalTransport } from './signalTransport';
import { parsePresenceMessage, serializePresenceMessage, type LanSignalMessage, type PresenceMessage } from './protocol';

export const PRESENCE_PORT = 45822;
const PRESENCE_TTL_MS = 9_000;
const HEARTBEAT_MS = 3_000;

interface PresenceManagerOptions {
  port?: number;
  heartbeatMs?: number;
  targets?: () => PresenceTarget[];
  signalPort?: number;
  onSignalMessage?: (message: LanSignalMessage, address: string) => void;
}

interface PresenceRecord {
  message: PresenceMessage;
  address: string;
  presencePort: number;
  lastSeenMs: number;
}

export class PresenceRegistry {
  private readonly records = new Map<string, PresenceRecord>();

  upsert(message: PresenceMessage, address: string, presencePort: number, now = Date.now()): void {
    if (message.status === 'offline') {
      this.records.delete(message.participantId);
      return;
    }
    this.records.set(message.participantId, { message, address, presencePort, lastSeenMs: now });
  }

  removeExpired(now = Date.now()): void {
    for (const [participantId, record] of this.records) {
      if (now - record.lastSeenMs > record.message.ttlMs) this.records.delete(participantId);
    }
  }

  list(now = Date.now()): PresenceParticipant[] {
    this.removeExpired(now);
    return [...this.records.values()]
      .sort((a, b) => a.message.displayName.localeCompare(b.message.displayName) || a.message.participantId.localeCompare(b.message.participantId))
      .map((record) => ({
        participantId: record.message.participantId,
        roomId: record.message.roomId,
        displayName: record.message.displayName,
        address: record.address,
        presencePort: record.presencePort,
        lastSeenAt: new Date(record.lastSeenMs).toISOString(),
        isLocal: false,
        ...(record.message.signalPort === undefined ? {} : { signalPort: record.message.signalPort }),
        ...(record.message.fileTransferPort === undefined ? {} : { fileTransferPort: record.message.fileTransferPort }),
      }));
  }
}

export class PresenceManager {
  private socket?: dgram.Socket;
  private heartbeat?: NodeJS.Timeout;
  private active = false;
  private roomId = '';
  private displayName = '';
  private participantId = '';
  private signalPort?: number;
  private fileTransferPort?: number;
  private signalTransport?: LanSignalTransport;
  private lastError?: string;
  private readonly registry = new PresenceRegistry();

  constructor(
    private readonly logger: LabLogger,
    private readonly onState: (state: PresenceState) => void,
    private readonly options: PresenceManagerOptions = {},
  ) {}

  getState(): PresenceState {
    const now = Date.now();
    const participants = this.active ? [this.localParticipant(now), ...this.registry.list(now)] : [];
    return {
      active: this.active,
      ...(this.active ? {
        roomId: this.roomId,
        localParticipantId: this.participantId,
        localDisplayName: this.displayName,
      } : {}),
      participants,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  async start(roomId: string, displayName: string, signalPort = this.options.signalPort): Promise<PresenceState> {
    if (this.active) throw new Error('A presença LAN já está ativa. Pare-a antes de iniciar outra.');
    this.roomId = boundedText(roomId, 'sala', 80);
    this.displayName = boundedText(displayName, 'participante', 64);
    this.participantId = randomUUID();
    if (signalPort !== undefined && (!Number.isInteger(signalPort) || signalPort < 1 || signalPort > 65_535)) {
      throw new Error('A porta de sinalização deve estar entre 1 e 65535.');
    }
    this.signalPort = signalPort;
    this.fileTransferPort = undefined;
    this.lastError = undefined;
    const port = this.options.port ?? PRESENCE_PORT;
    if (signalPort !== undefined && signalPort === port) {
      throw new Error('A porta de sinalização deve ser diferente da porta de presença.');
    }
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = socket;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        this.socket = undefined;
        reject(error);
      };
      socket.once('error', fail);
      socket.bind({ address: '0.0.0.0', port, exclusive: false }, () => {
        settled = true;
        socket.off('error', fail);
        socket.setBroadcast(true);
        socket.on('message', (data, remote) => this.handleMessage(data, remote.address, remote.port));
        socket.on('error', (error) => this.handleRuntimeError(error));
        resolve();
      });
    }).catch(async (error: unknown) => {
      await closeSocket(socket);
      throw error;
    });

    if (signalPort !== undefined) {
      const signalTransport = new LanSignalTransport(this.participantId, this.roomId, {
        bindAddress: '0.0.0.0',
        port: signalPort,
        onMessage: (message, address) => this.options.onSignalMessage?.(message, address),
        onError: (error) => this.handleRuntimeError(error),
      });
      try {
        await signalTransport.start();
        this.signalTransport = signalTransport;
      } catch (error) {
        this.socket = undefined;
        await closeSocket(socket);
        throw error;
      }
    }

    this.active = true;
    this.logger.add({ level: 'success', localAddress: '0.0.0.0', port, result: `Presença LAN iniciada na sala ${this.roomId}` });
    this.emitState();
    this.send('online');
    const heartbeatMs = this.options.heartbeatMs ?? HEARTBEAT_MS;
    this.heartbeat = setInterval(() => {
      this.registry.removeExpired();
      this.send('online');
      this.emitState();
    }, heartbeatMs);
    return this.getState();
  }

  async stop(): Promise<PresenceState> {
    if (!this.active) return this.getState();
    this.send('offline');
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = undefined;
    const socket = this.socket;
    this.socket = undefined;
    const signalTransport = this.signalTransport;
    this.signalTransport = undefined;
    this.active = false;
    this.registry.removeExpired(Number.POSITIVE_INFINITY);
    if (socket) await closeSocket(socket);
    if (signalTransport) await signalTransport.stop();
    this.logger.add({ level: 'info', localAddress: '0.0.0.0', port: this.options.port ?? PRESENCE_PORT, result: 'Presença LAN parada' });
    this.emitState();
    return this.getState();
  }

  async sendSignal(message: LanSignalMessage, address: string, port: number): Promise<void> {
    if (!this.signalTransport) throw new Error('O transporte de sinalização não está ativo.');
    await this.signalTransport.send(message, address, port);
  }

  setFileTransferPort(port: number): void {
    if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('A porta de arquivos deve estar entre 1 e 65535.');
    if (!this.active) throw new Error('A presença LAN não está ativa.');
    this.fileTransferPort = port;
    this.send('online');
    this.emitState();
  }

  private handleMessage(data: Buffer, address: string, remotePort: number): void {
    const message = parsePresenceMessage(data);
    if (!message || !this.active || message.roomId !== this.roomId || message.participantId === this.participantId) return;
    this.registry.upsert(message, address, remotePort);
    this.emitState();
  }

  private send(status: PresenceMessage['status']): void {
    if (!this.socket || !this.active) return;
    const message: PresenceMessage = {
      type: 'presence', version: 1, status, roomId: this.roomId, participantId: this.participantId,
      displayName: this.displayName, timestamp: Date.now(), ttlMs: PRESENCE_TTL_MS,
      ...(this.signalPort === undefined ? {} : { signalPort: this.signalPort }),
      ...(this.fileTransferPort === undefined ? {} : { fileTransferPort: this.fileTransferPort }),
    };
    const payload = serializePresenceMessage(message);
    const port = this.options.port ?? PRESENCE_PORT;
    for (const target of (this.options.targets ?? listLanBroadcastTargets)()) {
      this.socket.send(payload, port, target.address, (error) => {
        if (error) this.handleRuntimeError(error);
      });
    }
  }

  private localParticipant(now: number): PresenceParticipant {
    return {
      participantId: this.participantId, roomId: this.roomId, displayName: this.displayName,
      lastSeenAt: new Date(now).toISOString(), presencePort: this.options.port ?? PRESENCE_PORT, isLocal: true,
      ...(this.signalPort === undefined ? {} : { signalPort: this.signalPort }),
      ...(this.fileTransferPort === undefined ? {} : { fileTransferPort: this.fileTransferPort }),
    };
  }

  private emitState(): void { this.onState(this.getState()); }

  private handleRuntimeError(error: Error): void {
    this.lastError = `Presença LAN: ${error.message}`;
    this.logger.add({ level: 'error', localAddress: '0.0.0.0', port: this.options.port ?? PRESENCE_PORT, result: this.lastError });
    this.emitState();
  }
}

function boundedText(value: string, field: string, maximum: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maximum) throw new Error(`${field} deve ter entre 1 e ${maximum} caracteres.`);
  return normalized;
}

function closeSocket(socket: dgram.Socket): Promise<void> {
  return new Promise((resolve) => {
    try { socket.close(() => resolve()); } catch { resolve(); }
  });
}
