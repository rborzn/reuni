import path from 'node:path';
import { FileTransferReceiver, type CompletedTransfer, type ReceiverResult } from './fileTransferReceiver';
import type { FileTransferFrame } from './fileTransferTransport';
import { persistCompletedTransfer, type PersistedTransfer } from './fileTransferPersistence';

export type FileTransferSessionStatus = 'receiving' | 'persisting' | 'completed' | 'cancelled' | 'failed';

export interface FileTransferSessionSnapshot {
  jobId: string;
  status: FileTransferSessionStatus;
  progress: number;
  path?: string;
  bytes?: number;
  error?: string;
}

export interface FileTransferSessionOptions {
  maxActiveTransfers?: number;
  onProgress?: (snapshot: FileTransferSessionSnapshot) => void;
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

  constructor(
    private readonly localParticipantId: string,
    private readonly roomId: string,
    private readonly tempRoot: string,
    options: FileTransferSessionOptions = {},
  ) {
    if (!localParticipantId.trim() || !roomId.trim()) throw new Error('Participante e sala são obrigatórios.');
    if (!path.isAbsolute(tempRoot)) throw new Error('A raiz temporária deve ser absoluta.');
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

  async waitForPersistence(jobId: string): Promise<PersistedTransfer | null> {
    const pending = this.pending.get(jobId);
    if (pending) return pending;
    const snapshot = this.snapshots.get(jobId);
    if (snapshot?.status === 'completed' && snapshot.path !== undefined && snapshot.bytes !== undefined) {
      return { path: snapshot.path, bytes: snapshot.bytes };
    }
    return null;
  }

  forget(jobId: string): boolean {
    this.pending.delete(jobId);
    this.snapshots.delete(jobId);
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
      notify?.(completed);
    } catch (reason: unknown) {
      const failed: FileTransferSessionSnapshot = {
        jobId: transfer.jobId,
        status: 'failed',
        progress: 1,
        error: reason instanceof Error ? reason.message : String(reason),
      };
      this.snapshots.set(transfer.jobId, failed);
      notify?.(failed);
    } finally {
      this.pending.delete(transfer.jobId);
    }
  }
}
