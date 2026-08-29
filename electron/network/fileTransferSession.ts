import fs from 'node:fs/promises';
import path from 'node:path';
import { FileTransferReceiver, type CompletedTransfer, type ReceiverResult } from './fileTransferReceiver';
import { LanFileTransferTransport, type FileTransferFrame } from './fileTransferTransport';
import { persistCompletedTransfer, type PersistedTransfer } from './fileTransferPersistence';
import type { FileTransferSnapshot } from '../../src/types/network';
import { createTransferChunk, createTransferJob, createTransferManifest, validateTransferInput, type TransferChunk } from '../../src/storage/sharedTransfer';
import { SHARED_LIMITS } from '../../src/storage/sharedFiles';
import { validatePort } from './protocol';

export type FileTransferSessionStatus = FileTransferSnapshot['status'];
export type FileTransferSessionSnapshot = FileTransferSnapshot;

export interface FileTransferSessionOptions {
  maxActiveTransfers?: number;
  bindAddress?: string;
  port?: number;
  onError?: (error: Error) => void;
  onProgress?: (snapshot: FileTransferSessionSnapshot) => void;
}

export interface FileTransferTarget {
  participantId: string;
  address: string;
  port: number;
}

interface PreparedSend {
  jobId: string;
  manifest: import('../../src/storage/sharedTransfer').TransferManifest;
  chunks: TransferChunk[];
  target: FileTransferTarget;
  bytes: number;
}

/**
 * Liga o receptor ao armazenamento temporário controlado.
 * O transporte/socket continua sendo responsabilidade do chamador: esta sessão
 * só aceita frames já recebidos pelo processo Electron e nunca recebe um caminho
 * de destino vindo da interface.
 */
export class FileTransferSession {
  private readonly receiver: FileTransferReceiver;
  private readonly snapshots = new Map<string, FileTransferSessionSnapshot>();
  private readonly pending = new Map<string, Promise<PersistedTransfer>>();
  private readonly waiters = new Map<string, Array<(result: PersistedTransfer | null) => void>>();
  private readonly activeSends = new Map<string, AbortController>();
  private readonly sendWaiters = new Map<string, Array<(result: FileTransferSessionSnapshot | null) => void>>();
  private readonly notify?: (snapshot: FileTransferSessionSnapshot) => void;
  private transport: LanFileTransferTransport | null = null;

  constructor(
    private readonly localParticipantId: string,
    private readonly roomId: string,
    private readonly tempRoot: string,
    options: FileTransferSessionOptions = {},
  ) {
    if (!localParticipantId.trim() || !roomId.trim()) throw new Error('Participante e sala são obrigatórios.');
    if (!path.isAbsolute(tempRoot)) throw new Error('A raiz temporária deve ser absoluta.');
    this.notify = options.onProgress;
    this.receiver = new FileTransferReceiver(localParticipantId, roomId, {
      maxActiveTransfers: options.maxActiveTransfers,
      onProgress: (jobId, progress) => {
        const current = this.snapshots.get(jobId);
        const snapshot: FileTransferSessionSnapshot = {
          jobId,
          status: current?.status === 'persisting' || current?.status === 'completed' ? current.status : 'receiving',
          progress: Math.max(current?.progress ?? 0, progress),
          ...(current?.path ? { path: current.path } : {}),
          ...(current?.bytes === undefined ? {} : { bytes: current.bytes }),
          ...(current?.error ? { error: current.error } : {}),
        };
        this.snapshots.set(jobId, snapshot);
        options.onProgress?.(snapshot);
      },
      onCancelled: (jobId) => {
        const snapshot: FileTransferSessionSnapshot = { jobId, status: 'cancelled', progress: 0 };
        this.snapshots.set(jobId, snapshot);
        this.resolveWaiters(jobId, null);
        options.onProgress?.(snapshot);
      },
      onCompleted: (transfer) => { void this.persist(transfer, options.onProgress); },
    });
  }

  accept(frame: FileTransferFrame): ReceiverResult {
    const result = this.receiver.accept(frame);
    if (result.ok) {
      const current = this.snapshots.get(result.jobId);
      if (result.status === 'completed' && current?.status !== 'persisting' && current?.status !== 'completed') {
        this.snapshots.set(result.jobId, { jobId: result.jobId, status: 'persisting', progress: 1 });
      } else if (result.status !== 'cancelled' && !current) {
        this.snapshots.set(result.jobId, { jobId: result.jobId, status: result.status, progress: result.progress });
      }
    }
    return result;
  }

  get(jobId: string): FileTransferSessionSnapshot | null {
    const snapshot = this.snapshots.get(jobId);
    if (snapshot) return { ...snapshot };
    const received = this.receiver.get(jobId);
    if (!received || !received.ok) return null;
    const fallback: FileTransferSessionSnapshot = { jobId, status: received.status, progress: received.progress };
    this.snapshots.set(jobId, fallback);
    return { ...fallback };
  }

  list(): FileTransferSessionSnapshot[] {
    return [...this.snapshots.values()].map((snapshot) => ({ ...snapshot }));
  }

  get listeningPort(): number | undefined {
    return this.transport?.listeningPort;
  }

  async startTransport(options: Pick<FileTransferSessionOptions, 'bindAddress' | 'port' | 'onError'> = {}): Promise<number> {
    if (this.transport) throw new Error('O transporte de arquivos já está ativo.');
    const transport = new LanFileTransferTransport(this.localParticipantId, this.roomId, {
      bindAddress: options.bindAddress ?? '0.0.0.0',
      port: options.port ?? 0,
      onFrame: (frame) => { this.accept(frame); },
      onError: options.onError,
    });
    await transport.start();
    this.transport = transport;
    const port = transport.listeningPort;
    if (!port) {
      await transport.stop();
      this.transport = null;
      throw new Error('O transporte de arquivos não informou uma porta ativa.');
    }
    return port;
  }

  async stopTransport(): Promise<void> {
    for (const controller of this.activeSends.values()) controller.abort();
    const transport = this.transport;
    this.transport = null;
    if (transport) await transport.stop();
  }

  async startSendFile(rootPath: string, relativePath: string, target: FileTransferTarget): Promise<FileTransferSessionSnapshot> {
    const prepared = await this.prepareSend(rootPath, relativePath, target);
    const controller = new AbortController();
    this.activeSends.set(prepared.jobId, controller);
    const initial = this.publish({ jobId: prepared.jobId, status: 'sending', progress: 0 });
    void this.performSend(prepared, controller);
    return initial;
  }

  async sendFile(rootPath: string, relativePath: string, target: FileTransferTarget): Promise<FileTransferSessionSnapshot> {
    const prepared = await this.prepareSend(rootPath, relativePath, target);
    const controller = new AbortController();
    this.activeSends.set(prepared.jobId, controller);
    return this.performSend(prepared, controller);
  }

  cancelSend(jobId: string): boolean {
    const controller = this.activeSends.get(jobId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  async waitForSend(jobId: string): Promise<FileTransferSessionSnapshot | null> {
    const snapshot = this.snapshots.get(jobId);
    if (!snapshot || snapshot.status === 'sending') {
      return new Promise((resolve) => {
        const current = this.sendWaiters.get(jobId) ?? [];
        current.push(resolve);
        this.sendWaiters.set(jobId, current);
      });
    }
    return { ...snapshot };
  }

  private async prepareSend(rootPath: string, relativePath: string, target: FileTransferTarget): Promise<PreparedSend> {
    if (!this.transport) throw new Error('O transporte de arquivos não está ativo.');
    if (!path.isAbsolute(rootPath)) throw new Error('A raiz compartilhada deve ser absoluta.');
    if (!target.participantId.trim() || target.participantId === this.localParticipantId) throw new Error('Participante de destino inválido.');
    if (!target.address.trim()) throw new Error('Endereço de destino inválido.');
    validatePort(target.port);
    const validPath = validateTransferInput({ relativePath, size: 0 });
    if (!validPath.ok) throw new Error(`Arquivo não autorizado: ${validPath.reason}.`);
    const root = path.resolve(rootPath);
    const candidate = path.resolve(root, relativePath);
    if (!isWithinRoot(candidate, root)) throw new Error('Arquivo fora da raiz compartilhada.');
    const stats = await fs.lstat(candidate).catch(() => null);
    if (!stats || !stats.isFile() || stats.isSymbolicLink()) throw new Error('Somente arquivos regulares podem ser enviados.');
    if (stats.size > SHARED_LIMITS.maxFileBytes) throw new Error('Arquivo excede o limite permitido.');
    const validated = validateTransferInput({ relativePath, size: stats.size });
    if (!validated.ok) throw new Error(`Arquivo não autorizado: ${validated.reason}.`);
    const jobResult = createTransferJob(validated.value);
    if (!jobResult.ok) throw new Error(jobResult.reason);
    const manifestResult = createTransferManifest(jobResult.value);
    if (!manifestResult.ok) throw new Error(manifestResult.reason);
    const data = new Uint8Array(await fs.readFile(candidate));
    const chunks: TransferChunk[] = [];
    for (let index = 0; index < manifestResult.value.totalChunks; index += 1) {
      const offset = index * manifestResult.value.chunkSize;
      const chunkResult = createTransferChunk(manifestResult.value, index, data.slice(offset, offset + manifestResult.value.chunkSize));
      if (!chunkResult.ok) throw new Error(chunkResult.reason);
      chunks.push(chunkResult.value);
    }
    return {
      jobId: jobResult.value.id,
      manifest: manifestResult.value,
      chunks,
      target,
      bytes: stats.size,
    };
  }

  private async performSend(prepared: PreparedSend, controller: AbortController): Promise<FileTransferSessionSnapshot> {
    const setSnapshot = (snapshot: FileTransferSessionSnapshot): FileTransferSessionSnapshot => this.publish(snapshot);
    setSnapshot({ jobId: prepared.jobId, status: 'sending', progress: 0 });
    try {
      await this.transport!.sendTransfer(prepared.target.participantId, prepared.manifest, prepared.chunks, prepared.target.address, prepared.target.port, {
        signal: controller.signal,
        onProgress: (progress) => setSnapshot({ jobId: prepared.jobId, status: 'sending', progress }),
      });
      return setSnapshot({ jobId: prepared.jobId, status: 'completed', progress: 1, bytes: prepared.bytes });
    } catch (reason: unknown) {
      return setSnapshot({
        jobId: prepared.jobId,
        status: controller.signal.aborted ? 'cancelled' : 'failed',
        progress: 0,
        error: controller.signal.aborted ? undefined : (reason instanceof Error ? reason.message : String(reason)),
      });
    } finally {
      this.activeSends.delete(prepared.jobId);
    }
  }

  async waitForPersistence(jobId: string): Promise<PersistedTransfer | null> {
    const pending = this.pending.get(jobId);
    if (pending) return pending;
    const snapshot = this.snapshots.get(jobId);
    if (snapshot?.status === 'completed' && snapshot.path !== undefined && snapshot.bytes !== undefined) {
      return { path: snapshot.path, bytes: snapshot.bytes };
    }
    if (snapshot?.status === 'failed' || snapshot?.status === 'cancelled') return null;
    return new Promise((resolve) => {
      const current = this.waiters.get(jobId) ?? [];
      current.push(resolve);
      this.waiters.set(jobId, current);
    });
  }

  async consume(jobId: string): Promise<boolean> {
    const snapshot = this.snapshots.get(jobId);
    if (snapshot?.status !== 'completed' || !snapshot.path) return false;
    const filePath = path.resolve(snapshot.path);
    const root = path.resolve(this.tempRoot);
    if (!isWithinRoot(filePath, root) || filePath === root) throw new Error('Arquivo persistido fora da raiz temporária.');
    const stats = await fs.lstat(filePath).catch(() => null);
    if (!stats) return false;
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error('Somente arquivo persistido regular pode ser consumido.');
    await fs.rm(filePath, { force: true });
    await fs.rm(`${filePath}.part`, { force: true });
    this.forget(jobId);
    return true;
  }

  forget(jobId: string): boolean {
    this.activeSends.get(jobId)?.abort();
    this.pending.delete(jobId);
    this.snapshots.delete(jobId);
    this.resolveWaiters(jobId, null);
    this.resolveSendWaiters(jobId, null);
    return this.receiver.forget(jobId);
  }

  private async persist(transfer: CompletedTransfer, notify?: (snapshot: FileTransferSessionSnapshot) => void): Promise<void> {
    const persisting: FileTransferSessionSnapshot = { jobId: transfer.jobId, status: 'persisting', progress: 1 };
    this.snapshots.set(transfer.jobId, persisting);
    notify?.(persisting);
    const operation = persistCompletedTransfer(transfer, this.tempRoot);
    this.pending.set(transfer.jobId, operation);
    try {
      const saved = await operation;
      const completed: FileTransferSessionSnapshot = {
        jobId: transfer.jobId,
        status: 'completed',
        progress: 1,
        path: saved.path,
        bytes: saved.bytes,
      };
      this.snapshots.set(transfer.jobId, completed);
      this.resolveWaiters(transfer.jobId, saved);
      notify?.(completed);
    } catch (reason: unknown) {
      const failed: FileTransferSessionSnapshot = {
        jobId: transfer.jobId,
        status: 'failed',
        progress: 1,
        error: reason instanceof Error ? reason.message : String(reason),
      };
      this.snapshots.set(transfer.jobId, failed);
      this.resolveWaiters(transfer.jobId, null);
      notify?.(failed);
    } finally {
      this.pending.delete(transfer.jobId);
    }
  }

  private resolveWaiters(jobId: string, result: PersistedTransfer | null): void {
    const waiters = this.waiters.get(jobId);
    if (!waiters) return;
    this.waiters.delete(jobId);
    for (const resolve of waiters) resolve(result);
  }

  private publish(snapshot: FileTransferSessionSnapshot): FileTransferSessionSnapshot {
    this.snapshots.set(snapshot.jobId, snapshot);
    this.notify?.(snapshot);
    if (snapshot.status !== 'sending') this.resolveSendWaiters(snapshot.jobId, snapshot);
    return { ...snapshot };
  }

  private resolveSendWaiters(jobId: string, result: FileTransferSessionSnapshot | null): void {
    const waiters = this.sendWaiters.get(jobId);
    if (!waiters) return;
    this.sendWaiters.delete(jobId);
    for (const resolve of waiters) resolve(result ? { ...result } : null);
  }
}

function isWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
