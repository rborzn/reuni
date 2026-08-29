import { parseFileTransferFrame, type FileTransferFrame } from './fileTransferTransport';
import { TransferAssembler, type TransferAssembly, type TransferChunk, type TransferManifest } from '../../src/storage/sharedTransfer';

export interface CompletedTransfer {
  jobId: string;
  fromParticipantId: string;
  toParticipantId: string;
  manifest: TransferManifest;
  payload: Uint8Array;
}

export interface FileTransferReceiverOptions {
  maxActiveTransfers?: number;
  onProgress?: (jobId: string, fraction: number) => void;
  onCompleted?: (transfer: CompletedTransfer) => void;
  onCancelled?: (jobId: string, fromParticipantId: string) => void;
}

export type ReceiverResult =
  | { ok: true; jobId: string; status: 'receiving' | 'completed' | 'cancelled'; progress: number; payload?: Uint8Array }
  | { ok: false; reason: string };

interface IncomingTransfer {
  fromParticipantId: string;
  manifest: TransferManifest;
  assembler: TransferAssembler;
  status: 'receiving' | 'completed';
  progress: number;
}

export class FileTransferReceiver {
  private readonly transfers = new Map<string, IncomingTransfer>();
  private readonly maxActiveTransfers: number;

  constructor(
    private readonly localParticipantId: string,
    private readonly roomId: string,
    private readonly options: FileTransferReceiverOptions = {},
  ) {
    if (!localParticipantId.trim() || !roomId.trim()) throw new Error('Participante e sala são obrigatórios.');
    this.maxActiveTransfers = options.maxActiveTransfers ?? 4;
    if (!Number.isInteger(this.maxActiveTransfers) || this.maxActiveTransfers < 1 || this.maxActiveTransfers > 16) {
      throw new Error('O limite de transferências simultâneas deve estar entre 1 e 16.');
    }
  }

  accept(frame: FileTransferFrame): ReceiverResult {
    const parsed = parseFileTransferFrame(JSON.stringify(frame));
    if (!parsed || parsed.roomId !== this.roomId || parsed.toParticipantId !== this.localParticipantId ||
      parsed.fromParticipantId === this.localParticipantId) return { ok: false, reason: 'frame-rejeitado' };

    if (parsed.type === 'transfer-manifest') return this.acceptManifest(parsed);
    if (parsed.type === 'transfer-cancel') return this.acceptCancel(parsed);
    return this.acceptChunk(parsed);
  }

  get(jobId: string): ReceiverResult | null {
    const transfer = this.transfers.get(jobId);
    if (!transfer) return null;
    return this.snapshot(jobId, transfer);
  }

  forget(jobId: string): boolean {
    return this.transfers.delete(jobId);
  }

  private acceptManifest(frame: Extract<FileTransferFrame, { type: 'transfer-manifest' }>): ReceiverResult {
    const existing = this.transfers.get(frame.manifest.jobId);
    if (existing) {
      if (existing.fromParticipantId !== frame.fromParticipantId || !sameManifest(existing.manifest, frame.manifest)) {
        return { ok: false, reason: 'manifesto-conflitante' };
      }
      return this.snapshot(frame.manifest.jobId, existing);
    }
    if (this.transfers.size >= this.maxActiveTransfers) return { ok: false, reason: 'limite-de-transferencias' };
    const manifest = { ...frame.manifest };
    const transfer: IncomingTransfer = {
      fromParticipantId: frame.fromParticipantId,
      manifest,
      assembler: new TransferAssembler(manifest),
      status: 'receiving',
      progress: 0,
    };
    this.transfers.set(manifest.jobId, transfer);
    this.options.onProgress?.(manifest.jobId, 0);
    return this.snapshot(manifest.jobId, transfer);
  }

  private acceptChunk(frame: Extract<FileTransferFrame, { type: 'transfer-chunk' }>): ReceiverResult {
    const transfer = this.transfers.get(frame.jobId);
    if (!transfer) return { ok: false, reason: 'manifesto-ausente' };
    if (transfer.fromParticipantId !== frame.fromParticipantId) return { ok: false, reason: 'origem-incompativel' };
    const payload = Buffer.from(frame.payload, 'base64');
    const previousAssembly = transfer.assembler.assembly;
    const chunk: TransferChunk = {
      jobId: frame.jobId,
      index: frame.index,
      totalChunks: frame.totalChunks,
      byteOffset: frame.byteOffset,
      byteLength: frame.byteLength,
      payload: new Uint8Array(payload),
    };
    const result = transfer.assembler.accept(chunk);
    if (!result.ok) return result;
    const progress = Math.max(transfer.progress, progressOf(transfer.manifest, result.value));
    if (result.value.receivedBytes !== previousAssembly.receivedBytes && progress > transfer.progress) {
      transfer.progress = progress;
      this.options.onProgress?.(frame.jobId, progress);
    }
    if (result.value.complete && transfer.status !== 'completed') {
      transfer.status = 'completed';
      this.options.onCompleted?.({
        jobId: frame.jobId,
        fromParticipantId: transfer.fromParticipantId,
        toParticipantId: this.localParticipantId,
        manifest: { ...transfer.manifest },
        payload: new Uint8Array(result.value.payload ?? []),
      });
    }
    return { ok: true, jobId: frame.jobId, status: transfer.status, progress, ...(result.value.payload ? { payload: new Uint8Array(result.value.payload) } : {}) };
  }

  private acceptCancel(frame: Extract<FileTransferFrame, { type: 'transfer-cancel' }>): ReceiverResult {
    const transfer = this.transfers.get(frame.jobId);
    if (!transfer) return { ok: false, reason: 'manifesto-ausente' };
    if (transfer.fromParticipantId !== frame.fromParticipantId) return { ok: false, reason: 'origem-incompativel' };
    this.transfers.delete(frame.jobId);
    this.options.onCancelled?.(frame.jobId, frame.fromParticipantId);
    return { ok: true, jobId: frame.jobId, status: 'cancelled', progress: 0 };
  }

  private snapshot(jobId: string, transfer: IncomingTransfer): ReceiverResult {
    const assembly = transfer.assembler.assembly;
    return {
      ok: true,
      jobId,
      status: transfer.status,
      progress: transfer.progress,
      ...(assembly.payload ? { payload: new Uint8Array(assembly.payload) } : {}),
    };
  }
}

function progressOf(manifest: TransferManifest, assembly: TransferAssembly): number {
  if (assembly.complete || manifest.size === 0) return assembly.complete ? 1 : 0;
  return Math.min(1, assembly.receivedBytes / manifest.size);
}

function sameManifest(left: TransferManifest, right: TransferManifest): boolean {
  return left.jobId === right.jobId && left.relativePath === right.relativePath && left.name === right.name &&
    left.size === right.size && left.chunkSize === right.chunkSize && left.totalChunks === right.totalChunks;
}
