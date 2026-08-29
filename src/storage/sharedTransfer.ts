import { isSafeName, isWithinRoot, SHARED_LIMITS } from './sharedFiles';

export type TransferStatus = 'idle' | 'queued' | 'transferring' | 'completed' | 'cancelled' | 'failed';

export interface TransferInput {
  relativePath: string;
  size: number;
}

export interface TransferJob {
  id: string;
  relativePath: string;
  name: string;
  size: number;
  status: TransferStatus;
  progress: number;
  error?: string;
  createdAt: string;
}

export interface TransferResult {
  ok: boolean;
  status: TransferStatus;
  job: TransferJob | null;
}

/**
 * Envelope neutro de transporte para a futura transferência entre pares.
 * O contrato não abre sockets nem presume que o destinatário esteja conectado.
 */
export const TRANSFER_CHUNK_BYTES = 64 * 1024;

export interface TransferManifest {
  jobId: string;
  relativePath: string;
  name: string;
  size: number;
  chunkSize: number;
  totalChunks: number;
}

export interface TransferChunk {
  jobId: string;
  index: number;
  totalChunks: number;
  byteOffset: number;
  byteLength: number;
  payload: Uint8Array;
}

export interface TransferAssembly {
  complete: boolean;
  receivedBytes: number;
  payload?: Uint8Array;
}

export interface TransferAdapter {
  transfer(job: TransferJob, options: { signal: AbortSignal; onProgress: (fraction: number) => void }): Promise<void>;
}

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

function defaultId(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function nextProgress(current: number, reported: number): number {
  return Math.max(current, clampProgress(reported));
}

export function validateTransferInput(input: TransferInput): Result<TransferInput> {
  if (!isWithinRoot(input.relativePath)) return { ok: false, reason: 'traversal' };
  const name = input.relativePath.split('/').pop() ?? input.relativePath;
  if (!isSafeName(name)) return { ok: false, reason: 'malformed-name' };
  if (!Number.isFinite(input.size) || input.size < 0) return { ok: false, reason: 'tamanho-invalido' };
  if (input.size > SHARED_LIMITS.maxFileBytes) return { ok: false, reason: 'too-large' };
  return { ok: true, value: input };
}

export function createTransferJob(input: TransferInput, generateId: () => string = defaultId): Result<TransferJob> {
  const valid = validateTransferInput(input);
  if (!valid.ok) return valid;
  const job: TransferJob = {
    id: generateId(),
    relativePath: input.relativePath,
    name: input.relativePath.split('/').pop() ?? input.relativePath,
    size: input.size,
    status: 'queued',
    progress: 0,
    createdAt: new Date().toISOString(),
  };
  return { ok: true, value: job };
}

export function createTransferManifest(job: TransferJob, chunkSize = TRANSFER_CHUNK_BYTES): Result<TransferManifest> {
  const valid = validateTransferInput({ relativePath: job.relativePath, size: job.size });
  if (!valid.ok) return valid;
  if (!job.id || !Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > TRANSFER_CHUNK_BYTES) {
    return { ok: false, reason: 'chunk-size-invalido' };
  }
  return {
    ok: true,
    value: {
      jobId: job.id,
      relativePath: job.relativePath,
      name: job.name,
      size: job.size,
      chunkSize,
      totalChunks: Math.max(1, Math.ceil(job.size / chunkSize)),
    },
  };
}

export function createTransferChunk(manifest: TransferManifest, index: number, payload: Uint8Array): Result<TransferChunk> {
  if (!Number.isInteger(index) || index < 0 || index >= manifest.totalChunks) {
    return { ok: false, reason: 'indice-invalido' };
  }
  const byteOffset = index * manifest.chunkSize;
  const expectedLength = Math.min(manifest.chunkSize, Math.max(0, manifest.size - byteOffset));
  if (payload.byteLength !== expectedLength) return { ok: false, reason: 'tamanho-do-bloco-invalido' };
  return {
    ok: true,
    value: {
      jobId: manifest.jobId,
      index,
      totalChunks: manifest.totalChunks,
      byteOffset,
      byteLength: payload.byteLength,
      payload: new Uint8Array(payload),
    },
  };
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  return left.every((value, index) => value === right[index]);
}

export class TransferAssembler {
  private readonly chunks = new Map<number, TransferChunk>();

  constructor(private readonly manifest: TransferManifest) {}

  get assembly(): TransferAssembly {
    return this.snapshot();
  }

  accept(chunk: TransferChunk): Result<TransferAssembly> {
    if (chunk.jobId !== this.manifest.jobId || chunk.totalChunks !== this.manifest.totalChunks) {
      return { ok: false, reason: 'manifesto-incompativel' };
    }
    const valid = createTransferChunk(this.manifest, chunk.index, chunk.payload);
    if (!valid.ok) return valid;
    if (chunk.byteOffset !== valid.value.byteOffset || chunk.byteLength !== valid.value.byteLength) {
      return { ok: false, reason: 'metadados-do-bloco-invalidos' };
    }
    const previous = this.chunks.get(chunk.index);
    if (previous && !sameBytes(previous.payload, valid.value.payload)) {
      return { ok: false, reason: 'bloco-duplicado-conflitante' };
    }
    if (!previous) this.chunks.set(chunk.index, valid.value);
    return { ok: true, value: this.snapshot() };
  }

  private snapshot(): TransferAssembly {
    const receivedBytes = [...this.chunks.values()].reduce((total, chunk) => total + chunk.byteLength, 0);
    if (this.chunks.size !== this.manifest.totalChunks) return { complete: false, receivedBytes };
    const payload = new Uint8Array(this.manifest.size);
    for (const chunk of this.chunks.values()) payload.set(chunk.payload, chunk.byteOffset);
    return { complete: true, receivedBytes, payload };
  }
}

export function tempFilePath(job: TransferJob, tempRoot: string): string {
  const safe = isSafeName(job.name) ? job.name : 'transfer';
  const safeId = job.id.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'transfer';
  const root = tempRoot.endsWith('/') || tempRoot.endsWith('\\') ? tempRoot : `${tempRoot}/`;
  return `${root}${safeId}-${safe}`;
}

export function isWithinTempRoot(candidate: string, tempRoot: string): boolean {
  const root = tempRoot.endsWith('/') ? tempRoot : `${tempRoot}/`;
  if (!candidate.startsWith(root)) return false;
  const rest = candidate.slice(root.length);
  if (rest.includes('..') || rest.includes('/') || rest.includes('\\')) return false;
  return true;
}

export class TransferController {
  private job: TransferJob | null = null;
  private abort: AbortController | null = null;
  private tempCleaned = false;
  private readonly generateId: () => string;

  constructor(generateId: () => string = defaultId) {
    this.generateId = generateId;
  }

  get current(): TransferJob | null {
    return this.job;
  }

  queue(input: TransferInput): Result<TransferJob> {
    const created = createTransferJob(input, this.generateId);
    if (created.ok) this.job = created.value;
    return created;
  }

  async start(adapter: TransferAdapter): Promise<TransferResult> {
    if (!this.job) return { ok: false, status: 'idle', job: this.job };
    if (this.job.status !== 'queued') return { ok: false, status: this.job.status, job: this.job };
    this.abort = new AbortController();
    const job = { ...this.job, status: 'transferring' as TransferStatus, progress: 0 };
    this.job = job;
    try {
      await adapter.transfer(job, {
        signal: this.abort.signal,
        onProgress: (fraction) => {
          if (this.job && this.job.status === 'transferring') {
            this.job = { ...this.job, progress: nextProgress(this.job.progress, fraction) };
          }
        },
      });
      this.job = { ...this.job, status: 'completed', progress: 1 };
      return { ok: true, status: 'completed', job: this.job };
    } catch (reason: unknown) {
      if (this.abort.signal.aborted) {
        this.job = { ...this.job, status: 'cancelled' };
        return { ok: false, status: 'cancelled', job: this.job };
      }
      const message = reason instanceof Error ? reason.message : String(reason);
      this.job = { ...this.job, status: 'failed', error: message };
      return { ok: false, status: 'failed', job: this.job };
    }
  }

  cancel(): void {
    if (this.job && (this.job.status === 'queued' || this.job.status === 'transferring')) {
      this.abort?.abort();
      this.job = { ...this.job, status: 'cancelled' };
    }
  }

  cleanupTemp(
    tempRoot: string,
    removeFile: (path: string) => void,
    candidatePath = this.job ? tempFilePath(this.job, tempRoot) : '',
  ): boolean {
    if (this.tempCleaned || !this.job) return this.tempCleaned;
    if (!isWithinTempRoot(candidatePath, tempRoot)) return false;
    removeFile(candidatePath);
    this.tempCleaned = true;
    return true;
  }
}
