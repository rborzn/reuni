import { describe, expect, it, vi } from 'vitest';
import {
  clampProgress,
  createTransferChunk,
  createTransferJob,
  createTransferManifest,
  isWithinTempRoot,
  nextProgress,
  tempFilePath,
  TRANSFER_CHUNK_BYTES,
  TransferController,
  TransferAssembler,
  validateTransferInput,
  type TransferAdapter,
  type TransferJob,
} from '../src/storage/sharedTransfer';
import { SHARED_LIMITS } from '../src/storage/sharedFiles';

// Test double for the transport interface — unit-tests the controller contract only.
// It does NOT implement network, WebRTC, channels or participant transfer.
function stubAdapter(report: number[] = [1], fail = false): TransferAdapter {
  return {
    async transfer(_job: TransferJob, { signal, onProgress }) {
      for (const fraction of report) {
        if (signal.aborted) throw new DOMException('aborted', 'AbortError');
        onProgress(fraction);
      }
      if (fail) throw new Error('falha de disco');
    },
  };
}

function idGen(): () => string {
  let n = 0;
  return () => `t-${++n}`;
}

describe('validação e limites de transferência (M3)', () => {
  it('rejeita traversal, nome inválido, tamanho inválido e arquivo acima do limite', () => {
    expect(validateTransferInput({ relativePath: '../etc/passwd', size: 10 }).ok).toBe(false);
    expect(validateTransferInput({ relativePath: 'docs/bad\\name.txt', size: 10 }).ok).toBe(false);
    expect(validateTransferInput({ relativePath: 'x.txt', size: -1 }).ok).toBe(false);
    expect(validateTransferInput({ relativePath: 'grande.bin', size: SHARED_LIMITS.maxFileBytes + 1 }).ok).toBe(false);
    expect(validateTransferInput({ relativePath: 'docs/ok.txt', size: 1024 }).ok).toBe(true);
  });

  it('cria job em estado queued com progresso zero', () => {
    const job = createTransferJob({ relativePath: 'docs/ok.txt', size: 1024 }, idGen());
    expect(job.ok).toBe(true);
    expect(job.value.status).toBe('queued');
    expect(job.value.progress).toBe(0);
  });

  it('cria manifesto e blocos determinísticos para transporte futuro', () => {
    const job = createTransferJob({ relativePath: 'docs/video.bin', size: 150_000 }, idGen());
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    const manifest = createTransferManifest(job.value);
    expect(manifest.ok).toBe(true);
    if (!manifest.ok) return;
    expect(manifest.value.totalChunks).toBe(3);
    const first = createTransferChunk(manifest.value, 0, new Uint8Array(TRANSFER_CHUNK_BYTES));
    const last = createTransferChunk(manifest.value, 2, new Uint8Array(150_000 - TRANSFER_CHUNK_BYTES * 2));
    expect(first.ok && first.value.byteOffset).toBe(0);
    expect(last.ok && last.value.byteOffset).toBe(TRANSFER_CHUNK_BYTES * 2);
  });

  it('rejeita chunk size, índice e payload incompatíveis com o manifesto', () => {
    const job = createTransferJob({ relativePath: 'ok.txt', size: 10 }, idGen());
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    expect(createTransferManifest(job.value, TRANSFER_CHUNK_BYTES + 1).ok).toBe(false);
    const manifest = createTransferManifest(job.value, 4);
    expect(manifest.ok).toBe(true);
    if (!manifest.ok) return;
    expect(createTransferChunk(manifest.value, 2, new Uint8Array(0)).ok).toBe(false);
    expect(createTransferChunk(manifest.value, 0, new Uint8Array(3)).ok).toBe(false);
  });

  it('copia o payload para impedir mutação externa do envelope', () => {
    const job = createTransferJob({ relativePath: 'ok.txt', size: 2 }, idGen());
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    const manifest = createTransferManifest(job.value, 2);
    expect(manifest.ok).toBe(true);
    if (!manifest.ok) return;
    const source = new Uint8Array([1, 2]);
    const chunk = createTransferChunk(manifest.value, 0, source);
    expect(chunk.ok).toBe(true);
    source[0] = 9;
    expect(chunk.ok && chunk.value.payload[0]).toBe(1);
  });

  it('reconstitui blocos fora de ordem e aceita repetição idêntica sem duplicar bytes', () => {
    const job = createTransferJob({ relativePath: 'docs/data.bin', size: 6 }, idGen());
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    const manifest = createTransferManifest(job.value, 2);
    expect(manifest.ok).toBe(true);
    if (!manifest.ok) return;
    const assembler = new TransferAssembler(manifest.value);
    const first = createTransferChunk(manifest.value, 0, new Uint8Array([1, 2]));
    const second = createTransferChunk(manifest.value, 1, new Uint8Array([3, 4]));
    const last = createTransferChunk(manifest.value, 2, new Uint8Array([5, 6]));
    expect(first.ok && assembler.accept(first.value).value.complete).toBe(false);
    expect(second.ok && assembler.accept(second.value).value.complete).toBe(false);
    expect(first.ok && assembler.accept(first.value).value.receivedBytes).toBe(4);
    expect(last.ok).toBe(true);
    if (!last.ok) return;
    const result = assembler.accept(last.value);
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.complete).toBe(true);
    expect(result.ok && [...(result.value.payload ?? [])]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rejeita manifesto incompatível e bloco duplicado conflitante', () => {
    const job = createTransferJob({ relativePath: 'data.bin', size: 2 }, idGen());
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    const manifest = createTransferManifest(job.value, 2);
    expect(manifest.ok).toBe(true);
    if (!manifest.ok) return;
    const assembler = new TransferAssembler(manifest.value);
    const chunk = createTransferChunk(manifest.value, 0, new Uint8Array([1, 2]));
    expect(chunk.ok).toBe(true);
    if (!chunk.ok) return;
    expect(assembler.accept({ ...chunk.value, jobId: 'other' }).ok).toBe(false);
    expect(assembler.accept(chunk.value).ok).toBe(true);
    expect(assembler.accept({ ...chunk.value, payload: new Uint8Array([9, 9]) }).ok).toBe(false);
  });
});

describe('progresso e estados (M3)', () => {
  it('clampa e mantém progresso monotônico em 0..1', () => {
    expect(clampProgress(-0.5)).toBe(0);
    expect(clampProgress(2)).toBe(1);
    expect(nextProgress(0.3, 0.8)).toBe(0.8);
    expect(nextProgress(0.8, 0.5)).toBe(0.8);
    expect(nextProgress(0.8, 2)).toBe(1);
  });

  it('transição queued -> transferring -> completed e progresso final 1', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const result = await controller.start(stubAdapter([0.4, 0.9]));
    expect(result.ok).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.job?.progress).toBe(1);
  });

  it('progresso nunca diminui mesmo se o adaptador reportar valores menores', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    await controller.start(stubAdapter([0.3, 0.8, 0.5, 1]));
    expect(controller.current?.progress).toBe(1);
  });

  it('falha do adaptador resulta em failed com erro', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const result = await controller.start(stubAdapter([0.5], true));
    expect(result.status).toBe('failed');
    expect(result.job?.error).toContain('falha de disco');
  });
});

describe('cancelamento idempotente (M3)', () => {
  it('cancelar antes de iniciar vai para cancelled e impede start', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    controller.cancel();
    expect(controller.current?.status).toBe('cancelled');
    const result = await controller.start(stubAdapter());
    expect(result.status).toBe('cancelled');
  });

  it('cancelar durante a transferência aborta e marca cancelled', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const promise = controller.start({
      async transfer(_job, { signal, onProgress }) {
        onProgress(0.2);
        await new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
        throw new DOMException('aborted', 'AbortError');
      },
    });
    controller.cancel();
    const result = await promise;
    expect(result.status).toBe('cancelled');
  });

  it('cancelar novamente após cancelled é no-op (idempotente)', async () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    controller.cancel();
    controller.cancel();
    expect(controller.current?.status).toBe('cancelled');
  });
});

describe('raiz temporária e limpeza (M3)', () => {
  it('caminho temporário fica confinado à raiz e rejeita escapes', () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const job = controller.current!;
    const path = tempFilePath(job, '/tmp/share');
    expect(path.startsWith('/tmp/share/')).toBe(true);
    expect(isWithinTempRoot(path, '/tmp/share')).toBe(true);
    expect(isWithinTempRoot('/tmp/share/../escape', '/tmp/share')).toBe(false);
    expect(isWithinTempRoot('/etc/passwd', '/tmp/share')).toBe(false);
  });

  it('limpeza remove apenas dentro da raiz e é idempotente', () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const removeFile = vi.fn();
    expect(controller.cleanupTemp('/tmp/share', removeFile)).toBe(true);
    expect(removeFile).toHaveBeenCalledTimes(1);
    expect(controller.cleanupTemp('/tmp/share', removeFile)).toBe(true);
    expect(removeFile).toHaveBeenCalledTimes(1);
  });

  it('limpeza não remove fora da raiz', () => {
    const controller = new TransferController(idGen());
    controller.queue({ relativePath: 'docs/ok.txt', size: 1024 });
    const removeFile = vi.fn();
    expect(controller.cleanupTemp('/tmp/share', removeFile, '/outra/escape.tmp')).toBe(false);
    expect(removeFile).not.toHaveBeenCalled();
  });
});
