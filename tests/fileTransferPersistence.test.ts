import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { persistCompletedTransfer } from '../electron/network/fileTransferPersistence';
import type { CompletedTransfer } from '../electron/network/fileTransferReceiver';
import { tempFilePath, type TransferJob } from '../src/storage/sharedTransfer';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('persistência temporária de transferência (M3)', () => {
  it('grava atomicamente dentro da raiz e é idempotente', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-transfer-'));
    roots.push(root);
    const transfer = completedTransfer();
    const persisted = await persistCompletedTransfer(transfer, root);
    expect(await fs.readFile(persisted.path)).toEqual(Buffer.from([1, 2, 3, 4]));
    expect(persisted.bytes).toBe(4);
    expect(await persistCompletedTransfer(transfer, root)).toEqual(persisted);
    expect(await fs.readdir(root)).toEqual(['job-1-a.txt']);
  });

  it('rejeita raiz relativa, payload incompatível e temporário conflitante', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'reuni-transfer-'));
    roots.push(root);
    const transfer = completedTransfer();
    await expect(persistCompletedTransfer(transfer, 'relative-temp')).rejects.toThrow('absoluta');
    await expect(persistCompletedTransfer({ ...transfer, payload: new Uint8Array([1]) }, root)).rejects.toThrow('Payload');
    const job: TransferJob = { id: transfer.jobId, relativePath: transfer.manifest.relativePath, name: transfer.manifest.name, size: transfer.manifest.size, status: 'completed', progress: 1, createdAt: new Date(0).toISOString() };
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(tempFilePath(job, root), Buffer.from([9]));
    await expect(persistCompletedTransfer(transfer, root)).rejects.toThrow('incompatível');
  });

  it('sanitiza o id do job no nome temporário', () => {
    const job: TransferJob = { id: '../outside/evil', relativePath: 'docs/a.txt', name: 'a.txt', size: 1, status: 'queued', progress: 0, createdAt: new Date(0).toISOString() };
    const result = tempFilePath(job, 'C:/temp');
    expect(result).toBe('C:/temp/.._outside_evil-a.txt');
  });
});

function completedTransfer(): CompletedTransfer {
  return {
    jobId: 'job-1', fromParticipantId: 'sender', toParticipantId: 'receiver',
    manifest: { jobId: 'job-1', relativePath: 'docs/a.txt', name: 'a.txt', size: 4, chunkSize: 4, totalChunks: 1 },
    payload: new Uint8Array([1, 2, 3, 4]),
  };
}
