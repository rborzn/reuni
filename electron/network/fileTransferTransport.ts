import net from 'node:net';
import {
  createTransferChunk,
  createTransferManifest,
  TRANSFER_CHUNK_BYTES,
  type TransferChunk,
  type TransferManifest,
} from '../../src/storage/sharedTransfer';
import { SHARED_LIMITS, isSafeName, isWithinRoot } from '../../src/storage/sharedFiles';
import { validatePort } from './protocol';

export const FILE_TRANSFER_LIMITS = {
  maxFrameBytes: 128 * 1024,
  maxJobIdLength: 120,
  maxParticipantIdLength: 80,
} as const;

export type FileTransferFrame =
  | {
      type: 'transfer-manifest';
      version: 1;
      roomId: string;
      fromParticipantId: string;
      toParticipantId: string;
      manifest: TransferManifest;
    }
  | {
      type: 'transfer-chunk';
      version: 1;
      roomId: string;
      fromParticipantId: string;
      toParticipantId: string;
      jobId: string;
      index: number;
      totalChunks: number;
      byteOffset: number;
      byteLength: number;
      payload: string;
    }
  | {
      type: 'transfer-cancel';
      version: 1;
      roomId: string;
      fromParticipantId: string;
      toParticipantId: string;
      jobId: string;
      reason?: string;
    };

export interface FileTransferTransportOptions {
  bindAddress?: string;
  port?: number;
  onFrame: (frame: FileTransferFrame, address: string) => void;
  onError?: (error: Error) => void;
}

export interface TransferSendOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

export class LanFileTransferTransport {
  private server?: net.Server;
  private active = false;
  private readonly connections = new Set<net.Socket>();

  constructor(
    private readonly localParticipantId: string,
    private readonly roomId: string,
    private readonly options: FileTransferTransportOptions,
  ) {
    if (!boundedText(localParticipantId, 1, FILE_TRANSFER_LIMITS.maxParticipantIdLength) || !boundedText(roomId, 1, 80)) {
      throw new Error('Participante e sala são obrigatórios.');
    }
  }

  get listeningPort(): number | undefined {
    if (!this.server) return undefined;
    const address = this.server.address();
    return typeof address === 'string' || !address ? undefined : address.port;
  }

  async start(): Promise<void> {
    if (this.active) throw new Error('O transporte de arquivos já está ativo.');
    const port = this.options.port ?? 0;
    validatePort(port, true);
    const server = net.createServer((socket) => this.acceptConnection(socket));
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        this.server = undefined;
        reject(error);
      };
      server.once('error', fail);
      server.listen({ host: this.options.bindAddress ?? '127.0.0.1', port }, () => {
        settled = true;
        server.off('error', fail);
        server.on('error', (error) => this.options.onError?.(error));
        this.active = true;
        resolve();
      });
    }).catch(async (error: unknown) => {
      await closeServer(server);
      throw error;
    });
  }

  async send(frame: FileTransferFrame, address: string, port: number): Promise<void> {
    await this.sendFrames([frame], address, port);
  }

  async sendTransfer(
    toParticipantId: string,
    manifest: TransferManifest,
    chunks: readonly TransferChunk[],
    address: string,
    port: number,
    options: TransferSendOptions = {},
  ): Promise<void> {
    const validManifest = createTransferManifest({
      id: manifest.jobId,
      relativePath: manifest.relativePath,
      name: manifest.name,
      size: manifest.size,
      status: 'queued',
      progress: 0,
      createdAt: new Date(0).toISOString(),
    }, manifest.chunkSize);
    if (!validManifest.ok || !sameManifest(validManifest.value, manifest)) throw new Error('Manifesto de transferência inválido.');
    if (chunks.length !== manifest.totalChunks) throw new Error('Quantidade de blocos incompatível com o manifesto.');

    const frames: FileTransferFrame[] = [{
      type: 'transfer-manifest', version: 1, roomId: this.roomId,
      fromParticipantId: this.localParticipantId, toParticipantId, manifest,
    }];
    const seen = new Set<number>();
    for (const chunk of chunks) {
      if (options.signal?.aborted) throw new Error('Transferência cancelada.');
      const validChunk = createTransferChunk(manifest, chunk.index, chunk.payload);
      if (!validChunk.ok || chunk.jobId !== manifest.jobId || chunk.totalChunks !== manifest.totalChunks ||
        chunk.byteOffset !== validChunk.value.byteOffset || chunk.byteLength !== validChunk.value.byteLength || seen.has(chunk.index)) {
        throw new Error('Bloco incompatível com o manifesto.');
      }
      seen.add(chunk.index);
      frames.push({
        type: 'transfer-chunk', version: 1, roomId: this.roomId,
        fromParticipantId: this.localParticipantId, toParticipantId,
        jobId: chunk.jobId, index: chunk.index, totalChunks: chunk.totalChunks,
        byteOffset: chunk.byteOffset, byteLength: chunk.byteLength,
        payload: Buffer.from(chunk.payload).toString('base64'),
      });
    }
    await this.sendFrames(frames, address, port, options.signal, options.onProgress);
  }

  async sendCancel(toParticipantId: string, jobId: string, address: string, port: number, reason?: string): Promise<void> {
    if (!boundedText(jobId, 1, FILE_TRANSFER_LIMITS.maxJobIdLength)) throw new Error('Job de transferência inválido.');
    await this.send({
      type: 'transfer-cancel', version: 1, roomId: this.roomId,
      fromParticipantId: this.localParticipantId, toParticipantId, jobId,
      ...(reason === undefined ? {} : { reason: reason.slice(0, 160) }),
    }, address, port);
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    this.active = false;
    for (const connection of this.connections) connection.destroy();
    this.connections.clear();
    const server = this.server;
    this.server = undefined;
    await closeServer(server);
  }

  private async sendFrames(
    frames: readonly FileTransferFrame[],
    address: string,
    port: number,
    signal?: AbortSignal,
    onProgress?: (fraction: number) => void,
  ): Promise<void> {
    if (!this.active) throw new Error('O transporte de arquivos não está ativo.');
    if (!boundedText(address, 1, 255)) throw new Error('Endereço de transferência inválido.');
    validatePort(port);
    if (frames.length === 0) throw new Error('Nenhum frame de transferência informado.');
    const encoded = frames.map(serializeFileTransferFrame);
    const socket = new net.Socket();
    await connectSocket(socket, address, port);
    try {
      for (let index = 0; index < encoded.length; index += 1) {
        if (signal?.aborted) throw new Error('Transferência cancelada.');
        await writeSocket(socket, encoded[index]!);
        onProgress?.((index + 1) / encoded.length);
      }
      await endSocket(socket);
    } finally {
      socket.destroy();
    }
  }

  private acceptConnection(socket: net.Socket): void {
    this.connections.add(socket);
    let pending = Buffer.alloc(0);
    const address = socket.remoteAddress ?? '';
    socket.on('data', (data: Buffer) => {
      pending = Buffer.concat([pending, data]);
      while (pending.length >= 4) {
        const frameLength = pending.readUInt32BE(0);
        if (frameLength < 1 || frameLength > FILE_TRANSFER_LIMITS.maxFrameBytes) {
          this.failConnection(socket, new Error('Frame de transferência excede o limite.'));
          return;
        }
        if (pending.length < frameLength + 4) return;
        const frameData = pending.subarray(4, frameLength + 4);
        pending = pending.subarray(frameLength + 4);
        const frame = parseFileTransferFrame(frameData);
        if (!frame || frame.roomId !== this.roomId || frame.toParticipantId !== this.localParticipantId ||
          frame.fromParticipantId === this.localParticipantId) {
          this.failConnection(socket, new Error('Frame de transferência rejeitado.'));
          return;
        }
        this.options.onFrame(frame, address);
      }
    });
    socket.on('error', (error) => this.options.onError?.(error));
    socket.on('close', () => this.connections.delete(socket));
  }

  private failConnection(socket: net.Socket, error: Error): void {
    this.options.onError?.(error);
    socket.destroy();
  }
}

export function serializeFileTransferFrame(frame: FileTransferFrame): Buffer {
  validateFrame(frame);
  const payload = Buffer.from(JSON.stringify(frame), 'utf8');
  if (payload.byteLength > FILE_TRANSFER_LIMITS.maxFrameBytes) throw new Error('Frame de transferência excede o limite.');
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32BE(payload.byteLength, 0);
  return Buffer.concat([header, payload]);
}

export function parseFileTransferFrame(data: Buffer | string): FileTransferFrame | null {
  try {
    const payload = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    if (payload.byteLength < 1 || payload.byteLength > FILE_TRANSFER_LIMITS.maxFrameBytes) return null;
    const value: unknown = JSON.parse(payload.toString('utf8'));
    if (!value || typeof value !== 'object') return null;
    const frame = value as Partial<FileTransferFrame>;
    validateFrame(frame as FileTransferFrame);
    return frame as FileTransferFrame;
  } catch {
    return null;
  }
}

function validateFrame(frame: FileTransferFrame): void {
  if (!frame || frame.version !== 1 || !boundedText(frame.roomId, 1, 80) ||
    !boundedText(frame.fromParticipantId, 1, FILE_TRANSFER_LIMITS.maxParticipantIdLength) ||
    !boundedText(frame.toParticipantId, 1, FILE_TRANSFER_LIMITS.maxParticipantIdLength) ||
    frame.fromParticipantId === frame.toParticipantId) throw new Error('Identidade do frame de transferência inválida.');
  if (frame.type === 'transfer-manifest') {
    validateManifest(frame.manifest);
    return;
  }
  if (frame.type === 'transfer-cancel') {
    if (!boundedText(frame.jobId, 1, FILE_TRANSFER_LIMITS.maxJobIdLength) || (frame.reason !== undefined && frame.reason.length > 160)) {
      throw new Error('Cancelamento de transferência inválido.');
    }
    return;
  }
  if (frame.type !== 'transfer-chunk' || !boundedText(frame.jobId, 1, FILE_TRANSFER_LIMITS.maxJobIdLength) ||
    !Number.isInteger(frame.index) || frame.index < 0 || !Number.isInteger(frame.totalChunks) || frame.totalChunks < 1 ||
    frame.index >= frame.totalChunks || !Number.isInteger(frame.byteOffset) || frame.byteOffset < 0 ||
    !Number.isInteger(frame.byteLength) || frame.byteLength < 0 || frame.byteLength > TRANSFER_CHUNK_BYTES ||
    typeof frame.payload !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(frame.payload)) throw new Error('Bloco de transferência inválido.');
  const payload = Buffer.from(frame.payload, 'base64');
  if (payload.byteLength !== frame.byteLength) throw new Error('Tamanho do bloco de transferência inválido.');
}

function validateManifest(manifest: TransferManifest): void {
  if (!manifest || !boundedText(manifest.jobId, 1, FILE_TRANSFER_LIMITS.maxJobIdLength) ||
    !boundedText(manifest.relativePath, 1, 1_024) || !isWithinRoot(manifest.relativePath) ||
    !boundedText(manifest.name, 1, 255) || !isSafeName(manifest.name) ||
    !Number.isInteger(manifest.size) || manifest.size < 0 || manifest.size > SHARED_LIMITS.maxFileBytes ||
    !Number.isInteger(manifest.chunkSize) || manifest.chunkSize < 1 || manifest.chunkSize > TRANSFER_CHUNK_BYTES ||
    !Number.isInteger(manifest.totalChunks) || manifest.totalChunks !== Math.max(1, Math.ceil(manifest.size / manifest.chunkSize)) ||
    manifest.name !== manifest.relativePath.split('/').pop()) throw new Error('Manifesto de transferência inválido.');
}

function sameManifest(left: TransferManifest, right: TransferManifest): boolean {
  return left.jobId === right.jobId && left.relativePath === right.relativePath && left.name === right.name &&
    left.size === right.size && left.chunkSize === right.chunkSize && left.totalChunks === right.totalChunks;
}

function boundedText(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === 'string' && value.trim().length >= minimum && value.length <= maximum;
}

function connectSocket(socket: net.Socket, address: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const fail = (error: Error): void => { socket.off('connect', connected); reject(error); };
    const connected = (): void => { socket.off('error', fail); resolve(); };
    socket.once('error', fail);
    socket.once('connect', connected);
    socket.connect(port, address);
  });
}

function writeSocket(socket: net.Socket, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(data, (error) => error ? reject(error) : resolve());
  });
}

function endSocket(socket: net.Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.end(() => { socket.removeListener('error', reject); resolve(); });
  });
}

function closeServer(server: net.Server): Promise<void> {
  return new Promise((resolve) => {
    try { server.close(() => resolve()); } catch { resolve(); }
  });
}
