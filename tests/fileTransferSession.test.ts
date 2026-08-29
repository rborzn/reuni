import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileTransferSession } from '../electron/network/fileTransferSession';
import { createTransferChunk, createTransferManifest, createTransferJob, type TransferManifest } from '../src/storage/sharedTransfer';
import type { FileTransferFrame } from '../electron/network/fileTransferTransport';

function manifest(): TransferManifest {
  const job = createTransferJob({ relativePath: 'docs/nota.txt', size: 4 }, () => 'job-session');
  if (!job.ok) throw new Error(job.reason);
  const result = createTransferManifest(job.value, 4);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('FileTransferSession', () => {
  it('persiste uma transferência concluída sem aceitar caminho da UI', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-session-'));
    try {
      const session = new FileTransferSession('receiver', 'sala-local', tempRoot);
      const transferManifest = manifest();
      const chunk = createTransferChunk(transferManifest, 0, new Uint8Array([1, 2, 3, 4]));
      if (!chunk.ok) throw new Error(chunk.reason);
      const base = { version: 1 as const, roomId: 'sala-local', fromParticipantId: 'sender', toParticipantId: 'receiver' };
      expect(session.accept({ ...base, type: 'transfer-manifest', manifest: transferManifest })).toMatchObject({ ok: true, status: 'receiving' });
      const completed = session.accept({
        ...base,
        type: 'transfer-chunk',
        jobId: chunk.value.jobId,
        index: chunk.value.index,
        totalChunks: chunk.value.totalChunks,
        byteOffset: chunk.value.byteOffset,
        byteLength: chunk.value.byteLength,
        payload: Buffer.from(chunk.value.payload).toString('base64'),
      } satisfies FileTransferFrame);
      expect(completed).toMatchObject({ ok: true, status: 'completed', progress: 1 });
      const saved = await session.waitForPersistence('job-session');
      expect(saved?.bytes).toBe(4);
      expect(saved?.path.startsWith(path.resolve(tempRoot))).toBe(true);
      await expect(fs.readFile(saved!.path)).resolves.toEqual(Buffer.from([1, 2, 3, 4]));
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  it('rejeita raiz temporária relativa antes de criar receptor', () => {
    expect(() => new FileTransferSession('receiver', 'sala-local', 'temp')).toThrow('absoluta');
  });
});
